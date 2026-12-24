using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application.Auth;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Crm;
using Mostrar.Application.Notifications;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Jobs;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Sales;

/// <summary>
/// Task 1.8 "Done when": a 6% discount by a Salesperson becomes Pending approval and the Owner approves it; Revise creates
/// v2 and locks v1. Plus GST type, totals, turn down, customer answers, expiry, scope and "size in use". Both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class QuotationsTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    /// <summary>Task F.43: the answer of the first save got lost (or both saves are on their way), so the same quotation is sent again.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_same_new_quotation_saved_again_is_never_made_twice(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var lead = await LeadAsync(sales, "Ruby Jewels", "9847012345");
        var request = Request(s, null, lead.Id, "33", [TypedLine(s, "Counter set", 1, 10000m, 0m)], []) with { ClientKey = Guid.NewGuid() };

        var first = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", request);
        var again = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", request with { Lines = [TypedLine(s, "Counter set", 3, 10000m, 0m)] });
        Assert.Equal((first.Id, first.Number, 30000m), (again.Id, again.Number, again.Totals.Taxable));
        Assert.Single(again.Lines);

        // Another person's request, or another key, makes its own.
        var others = await SendAsync<QuotationDto>(owner, HttpMethod.Post, "/api/quotations", request);
        var next = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", request with { ClientKey = Guid.NewGuid() });
        Assert.Equal(3, new[] { first.Id, others.Id, next.Id }.Distinct().Count());

        // Five at the very same moment: one quotation; the others update it or are asked to save again.
        var burst = request with { ClientKey = Guid.NewGuid(), Notes = "burst" };
        var answers = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => sales.PostAsJsonAsync(Uri("/api/quotations"), burst)));
        Assert.Contains(answers, a => a.IsSuccessStatusCode);
        Assert.All(answers, a => Assert.True(a.IsSuccessStatusCode || a.StatusCode == HttpStatusCode.Conflict, $"{a.StatusCode}"));
        await using var db = await databases.CreateContextAsync(provider);
        Assert.Equal(1, await db.Quotations.IgnoreQueryFilters().CountAsync(q => q.ClientKey == burst.ClientKey));

        // A sent one is not changed by a late save, and no second one is made.
        await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{again.Id}/send", Action(again));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PostAsJsonAsync(Uri("/api/quotations"), request)).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_discount_above_the_limit_needs_the_owner_and_revise_locks_the_old_version(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var bust = await ProductAsync(owner, s, "BUST-1", 3200m);
        var lead = await LeadAsync(sales, "Ruby Jewels", "9847012345");

        // A product line at 6% (rate from the catalogue, even if the request says otherwise), a typed line and a charge.
        var created = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", Request(s, null, lead.Id, "33",
            [ProductLine(bust.Variants[0].Id, 4, 6m) with { Rate = 1m }, TypedLine(s, "Counter set", 1, 10000m, 0m)],
            [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst, s.Hsn)]));
        Assert.Equal("QT/0001", created.Number);
        Assert.Equal("9403", created.Charges[0].HsnCode); // a charge keeps its HSN/SAC (task 5.7)
        Assert.Equal(HttpStatusCode.BadRequest, (await sales.PostAsJsonAsync(Uri("/api/quotations"), Request(s, null, lead.Id, "33",
            [TypedLine(s, "Counter set", 1, 10000m, 0m)], [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst, 999999)]))).StatusCode);
        Assert.Equal(1, created.VersionNumber);
        Assert.Equal("Draft", created.Status);
        Assert.Equal(Today.AddDays(15), created.ValidTill);
        Assert.Equal(3200m, created.Lines[0].Rate);
        Assert.Equal("BUST-1", created.Lines[0].ProductCode);
        Assert.False(created.Totals.IsInterState);
        // 12,800 − 6% = 12,032 + 10,000 + 1,000 = 23,032 taxable; GST 18% = 4,145.76 as CGST + SGST 2,072.88 each.
        Assert.Equal(23032m, created.Totals.Taxable);
        Assert.Equal((2072.88m, 2072.88m, 0m), (created.Totals.Cgst, created.Totals.Sgst, created.Totals.Igst));
        Assert.Equal(27178m, created.Totals.GrandTotal);
        Assert.Equal(0.24m, created.Totals.RoundOff);
        Assert.True(created.NeedsApproval);

        // Send → Pending approval (Salesperson limit 5%); locked; the salesperson cannot approve.
        var pending = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{created.Id}/send", Action(created));
        Assert.Equal("PendingApproval", pending.Status);
        Assert.False(pending.CanEdit);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri($"/api/quotations/{created.Id}/approve-discount"), Action(pending))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PutAsJsonAsync(Uri($"/api/quotations/{created.Id}"), Save(s, pending))).StatusCode);

        // The Owner finds it and approves: back to Draft, then the salesperson sends it.
        Assert.Equal([created.Id], (await ListAsync(owner, "/api/quotations?status=PendingApproval")).Items.Select(q => q.Id));
        var approved = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{created.Id}/approve-discount", Action(pending));
        Assert.Equal("Draft", approved.Status);
        Assert.Equal(6m, approved.ApprovedDiscountPercent);
        Assert.False((await GetAsync(sales, created.Id)).NeedsApproval);
        var sent = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{created.Id}/send", Action(approved));
        Assert.Equal("Sent", sent.Status);
        Assert.Equal("Quoted", (await sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{lead.Id}")))!.Status);

        // Revise → v2 (same number, Draft, approval kept); v1 is Revised and read-only; the list shows only v2.
        var v2 = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{created.Id}/revise", Action(sent));
        Assert.Equal(("QT/0001", 2, "Draft"), (v2.Number, v2.VersionNumber, v2.Status));
        Assert.Equal(sent.Totals.GrandTotal, v2.Totals.GrandTotal);
        Assert.Equal(2, v2.Lines.Count);
        Assert.Single(v2.Charges);
        Assert.False(v2.NeedsApproval);
        var v1 = await GetAsync(sales, created.Id);
        Assert.Equal("Revised", v1.Status);
        Assert.False(v1.CanEdit || v1.CanRevise || v1.CanSend);
        Assert.Equal([1, 2], v2.Versions.Select(v => v.VersionNumber));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PutAsJsonAsync(Uri($"/api/quotations/{created.Id}"), Save(s, v1))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PostAsJsonAsync(Uri($"/api/quotations/{created.Id}/revise"), Action(v1))).StatusCode);
        Assert.Equal([v2.Id], (await ListAsync(sales, "/api/quotations")).Items.Select(q => q.Id));
        Assert.Equal(2, (await ListAsync(sales, "/api/quotations?status=all")).Total);

        // Raising the discount above what was approved needs approval again; a stale version is refused.
        var raised = await SendAsync<QuotationDto>(sales, HttpMethod.Put, $"/api/quotations/{v2.Id}", Save(s, v2) with
        {
            Lines = [ProductLine(bust.Variants[0].Id, 4, 7m)],
        });
        Assert.True(raised.NeedsApproval);
        Assert.Equal(HttpStatusCode.Conflict, (await sales.PutAsJsonAsync(Uri($"/api/quotations/{v2.Id}"), Save(s, v2))).StatusCode);

        // A size on a quotation cannot be removed from the product.
        var product = (await owner.GetFromJsonAsync<ProductDto>(Uri($"/api/products/{bust.Id}")))!;
        using (var remove = await owner.PutAsJsonAsync(Uri($"/api/products/{bust.Id}"), SaveProduct(product) with
               {
                   Variants = [new SaveVariantRequest(null, "Other", null, null, null, 100m, null, true)],
               }))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, remove.StatusCode);
        }

        // Activity on the quotation tells the story.
        var lines = (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/quotation/{created.Id}/activity")))!.Items.Select(a => a.Text).ToList();
        Assert.Contains("Draft → Pending approval (discount 6%)", lines);
        Assert.Contains("Pending approval → Draft (discount 6% approved)", lines);
        Assert.Contains("Sent → Revised (v2 made)", lines);
    }

    /// <summary>
    /// Task F.47: after the Owner allowed a discount they are asked again only when one above the limit is added, raised or
    /// covers more pieces; fewer pieces, another order of the lines or a discount within the limit ask nothing.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task An_approved_discount_is_asked_again_only_when_it_goes_further(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var lead = await LeadAsync(sales, "Ruby Jewels", "9847012345");
        var tray = TypedLine(s, "Tray", 10, 1000m, 8m);
        var counter = TypedLine(s, "Counter set", 1, 10000m, 0m);

        // The Owner (no limit) approves 8% on 10 trays.
        async Task<QuotationDto> ApprovedAsync()
        {
            var q = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", Request(s, null, lead.Id, "33", [tray, counter], []));
            q = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{q.Id}/send", Action(q));
            q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{q.Id}/approve-discount", Action(q));
            Assert.False((await GetAsync(sales, q.Id)).NeedsApproval);
            return q;
        }

        Task<QuotationDto> SaveAsync(HttpClient who, QuotationDto q, params SaveQuotationLineRequest[] lines) =>
            SendAsync<QuotationDto>(who, HttpMethod.Put, $"/api/quotations/{q.Id}", Save(s, q) with { Lines = lines });

        var kept = await ApprovedAsync();
        kept = await SaveAsync(sales, kept, counter with { DiscountPercent = 5m }, tray); // other order, 5% is within the limit
        Assert.False(kept.NeedsApproval);
        kept = await SaveAsync(sales, kept, tray with { Quantity = 4 }, tray with { Quantity = 6, DiscountPercent = 7m }, counter); // split and lowered
        Assert.False(kept.NeedsApproval);
        kept = await SaveAsync(sales, kept, tray with { Quantity = 4 }, counter); // fewer
        Assert.False(kept.NeedsApproval);
        kept = await SaveAsync(sales, kept, tray with { Quantity = 5 }, counter); // more again
        Assert.True(kept.NeedsApproval);
        Assert.Null(kept.ApprovedDiscountPercent);
        Assert.Equal("PendingApproval", (await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{kept.Id}/send", Action(kept))).Status);

        Assert.True((await SaveAsync(sales, await ApprovedAsync(), tray, counter with { DiscountPercent = 8m })).NeedsApproval); // added on another line
        Assert.True((await SaveAsync(sales, await ApprovedAsync(), tray with { DiscountPercent = 9m }, counter)).NeedsApproval); // raised

        // The Owner's own change is the Owner's word.
        var byOwner = await SaveAsync(owner, await ApprovedAsync(), tray with { Quantity = 20 }, counter);
        Assert.False((await GetAsync(sales, byOwner.Id)).NeedsApproval);
        byOwner = await SaveAsync(owner, byOwner, tray with { DiscountPercent = 12m }, counter);
        Assert.Equal((12m, false), (byOwner.ApprovedDiscountPercent!.Value, (await GetAsync(sales, byOwner.Id)).NeedsApproval));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Igst_turn_down_answers_expiry_and_scope(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var bust = await ProductAsync(owner, s, "BUST-1", 3200m);
        var counter = await ProductAsync(owner, s, "CTR-1", 86000m);
        var tray = await ProductAsync(owner, s, "TRAY-1", 1450m);
        var customer = await CustomerAsync(owner, "Lakshmi Jewellers");

        // The sample quotation: Kerala showroom → IGST 18% = 18,522; total ₹1,21,422. Preview and save agree.
        long?[] showroom = [customer.Showrooms[0].Id];
        SaveQuotationLineRequest[] sample =
        [
            ProductLine(bust.Variants[0].Id, 4, 8m), ProductLine(counter.Variants[0].Id, 1, 8m), ProductLine(tray.Variants[0].Id, 6, 8m),
            TypedLine(s, "Installation at showroom", 1, 4000m, 0m),
        ];
        var preview = await SendAsync<QuotationPreviewDto>(owner, HttpMethod.Post, "/api/quotations/preview", new QuotationPreviewRequest("32", sample, []));
        var big = await SendAsync<QuotationDto>(owner, HttpMethod.Post, "/api/quotations", Request(s, customer.Id, null, "32", sample, []) with { ShowroomId = showroom[0] });
        foreach (var totals in new[] { preview.Totals, big.Totals })
        {
            Assert.True(totals.IsInterState);
            Assert.Equal((111500m, 8600m, 102900m, 18522m, 121422m), (totals.Gross, totals.Discount, totals.Taxable, totals.Igst, totals.GrandTotal));
            Assert.Equal("Rupees One Lakh Twenty-One Thousand Four Hundred Twenty-Two Only", totals.AmountInWords);
        }

        Assert.False(preview.NeedsApproval); // the Owner has no limit
        Assert.Equal("Lakshmi Jewellers", big.PartyName);
        Assert.NotNull(big.Showroom);

        // The salesperson does not see the Owner's quotation; the customer's list finds it.
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/quotations/{big.Id}"))).StatusCode);
        Assert.Equal(0, (await ListAsync(sales, "/api/quotations")).Total);
        Assert.Equal([big.Id], (await ListAsync(owner, $"/api/quotations?customerId={customer.Id}")).Items.Select(q => q.Id));

        // Field checks: no party, a showroom of another customer, no lines, a typed line without a rate.
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/quotations"), Request(s, null, null, "33", sample, [])), "customerId");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/quotations"), Request(s, customer.Id, null, "33", [], [])), "Lines");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/quotations"), Request(s, customer.Id, null, "33", [TypedLine(s, "X", 1, 0m, 0m) with { Rate = null }], [])), "Lines[0].Rate");
        // Task E.11: a typed line's size is 1 to 100,000 mm, and its finish must come from the Finishes list.
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/quotations"), Request(s, customer.Id, null, "33", [TypedLine(s, "X", 1, 10m, 0m) with { WidthMm = 0 }], [])), "lines[0].widthMm");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/quotations"), Request(s, customer.Id, null, "33", [TypedLine(s, "X", 1, 10m, 0m) with { FinishId = s.Nos }], [])), "lines[0].finishId");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/quotations"), Request(s, null, (await LeadAsync(owner, "X", "9847000001")).Id, "33", sample, []) with { ShowroomId = showroom[0] }), "showroomId");

        // Turn down needs a reason and sends it back to Draft with the reason.
        var lead = await LeadAsync(sales, "Gold Palace", "9847099999");
        var mine = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", Request(s, null, lead.Id, "33", [ProductLine(bust.Variants[0].Id, 1, 10m)], []));
        mine = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{mine.Id}/send", Action(mine));
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri($"/api/quotations/{mine.Id}/turn-down"), Action(mine)), "reason");
        var back = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{mine.Id}/turn-down", Action(mine) with { Reason = "Max 5% for this customer" });
        Assert.Equal(("Draft", "Max 5% for this customer"), (back.Status, back.TurnedDownReason));

        // Customer answers on a sent quotation: rejected needs a reason.
        var sent = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{big.Id}/send", Action(big));
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri($"/api/quotations/{big.Id}/customer-rejected"), Action(sent)), "reason");
        var rejected = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{big.Id}/customer-rejected", Action(sent) with { Reason = "Price too high" });
        Assert.Equal(("Rejected", "Price too high"), (rejected.Status, rejected.RejectedReason));
        var v2 = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{big.Id}/revise", Action(rejected));
        v2 = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{v2.Id}/send", Action(v2));
        Assert.Equal("Approved", (await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{v2.Id}/customer-approved", Action(v2))).Status);

        // Delete: only a Draft v1.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/quotations/{v2.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/quotations/{mine.Id}"))).StatusCode);
        // A deleted quotation leaves the list too, even though the list reads deleted customers' and leads' names (live bug 17 Dec 2026).
        var listed = (await owner.GetFromJsonAsync<PagedResult<QuotationListItemDto>>(Uri("/api/quotations?status=all&pageSize=100")))!;
        Assert.DoesNotContain(listed.Items, q => q.Id == mine.Id);
        Assert.Equal(listed.Items.Count, listed.Total);

        // Expiry: a Sent quotation past Valid till becomes Expired by the hourly work; Approved ones stay.
        var old = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", Request(s, null, lead.Id, "33", [ProductLine(bust.Variants[0].Id, 1, 0m)], []));
        old = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{old.Id}/send", Action(old));
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Quotations.IgnoreQueryFilters().Where(q => q.CompanyId == s.Company.CompanyId)
                .ExecuteUpdateAsync(u => u.SetProperty(q => q.ValidTill, Today.AddDays(-1)));
        }

        var neverSent = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", Request(s, null, lead.Id, "33", [ProductLine(bust.Variants[0].Id, 1, 10m)], []));

        await using (var scope = api.Services.CreateAsyncScope())
        {
            scope.ServiceProvider.GetRequiredService<JobCompany>().CompanyId = s.Company.CompanyId;
            Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<IQuotationService>().ExpireDueAsync(CancellationToken.None));
        }

        // Task F.47: said yes the day after: the old price may be kept, but only when it was really sent.
        var late = await GetAsync(sales, old.Id);
        Assert.Equal(("Expired", true), (late.Status, late.CanRecordAnswer));
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Quotations.IgnoreQueryFilters().Where(q => q.Id == neverSent.Id).ExecuteUpdateAsync(u => u.SetProperty(q => q.Status, QuotationStatus.Expired));
        }

        var never = await GetAsync(sales, neverSent.Id);
        Assert.Equal(("Expired", false), (never.Status, never.CanRecordAnswer));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PostAsJsonAsync(Uri($"/api/quotations/{never.Id}/customer-approved"), Action(never))).StatusCode);
        Assert.Equal("Approved", (await GetAsync(owner, v2.Id)).Status);
        var expiredLine = (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/quotation/{old.Id}/activity")))!.Items[0];
        Assert.StartsWith("Sent → Expired (valid till", expiredLine.Text, StringComparison.Ordinal);
        var honoured = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{old.Id}/customer-approved", Action(late));
        Assert.Equal(("Approved", old.Totals.GrandTotal), (honoured.Status, honoured.Totals.GrandTotal));
        Assert.Contains("old price kept", (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/quotation/{old.Id}/activity")))!.Items[0].Text, StringComparison.Ordinal);

        // Export works for the Owner; the Salesperson has no Export right.
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/quotations/export"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/quotations/export"))).StatusCode);
    }

    /// <summary>Task E.2: a product line prints its main photo left of the name; typed lines and damaged photos print none.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_pdf_shows_the_product_photo_beside_the_line(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var bust = await ProductAsync(owner, s, "BUST-1", 3200m);
        var lead = await LeadAsync(owner, "Ruby Jewels", "9847012345");
        var q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, "/api/quotations",
            Request(s, null, lead.Id, "33", [ProductLine(bust.Variants[0].Id, 4, 0m), TypedLine(s, "Counter set", 1, 10000m, 0m)], []));

        async Task<int> ImagesAsync() // picture objects in the PDF
        {
            using var pdf = await owner.GetAsync(Uri($"/api/quotations/{q.Id}/pdf"));
            Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
            var text = System.Text.Encoding.Latin1.GetString(await pdf.Content.ReadAsByteArrayAsync());
            return System.Text.RegularExpressions.Regex.Count(text, @"/Subtype\s*/Image");
        }

        async Task UploadAsync(byte[] content)
        {
            using var form = new MultipartFormDataContent();
            form.Add(new ByteArrayContent(content), "file", "photo.png");
            using var response = await owner.PostAsync(Uri($"/api/records/product/{bust.Id}/attachments"), form);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

        var before = await ImagesAsync();

        // A damaged photo (PNG head only) is the main photo: the PDF still prints, without a picture.
        await UploadAsync([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 1, 2, 3]);
        Assert.Equal(before, await ImagesAsync());

        // A real photo chosen as main prints.
        await UploadAsync(Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="));
        var photos = (await owner.GetFromJsonAsync<AttachmentListDto>(Uri($"/api/records/product/{bust.Id}/attachments")))!.Items;
        using (var main = await owner.PutAsJsonAsync(Uri($"/api/products/{bust.Id}/main-photo"), new SetMainPhotoRequest(photos.Max(p => p.Id))))
        {
            Assert.Equal(HttpStatusCode.OK, main.StatusCode);
        }

        Assert.True(await ImagesAsync() > before); // a picture (a see-through PNG adds its mask too)
    }

    /// <summary>Task 1.9: the PDF, the Send box texts, and the customer's link (opens once sent, stops after revise or Valid till).</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Pdf_share_texts_and_the_customer_link(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        using var anyone = api.CreateClient();
        var bust = await ProductAsync(owner, s, "BUST-1", 3200m);
        var customer = await CustomerAsync(owner, "Lakshmi Jewellers");
        var draft = await SendAsync<QuotationDto>(owner, HttpMethod.Post, "/api/quotations",
            Request(s, customer.Id, null, "32", [ProductLine(bust.Variants[0].Id, 4, 0m)], []) with { ShowroomId = customer.Showrooms[0].Id });

        // A Draft's PDF downloads for the Owner; the salesperson cannot see the Owner's quotation.
        using (var pdf = await owner.GetAsync(Uri($"/api/quotations/{draft.Id}/pdf")))
        {
            Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
            Assert.Equal("application/pdf", pdf.Content.Headers.ContentType?.MediaType);
            Assert.Equal("QT-0001.pdf", pdf.Content.Headers.ContentDisposition?.FileNameStar);
            Assert.StartsWith("%PDF", System.Text.Encoding.ASCII.GetString(await pdf.Content.ReadAsByteArrayAsync(), 0, 4), StringComparison.Ordinal);
        }

        // Task 5.6: a copy is kept in the quotation's own folder, named with its version.
        await using (var kept = api.Services.GetRequiredService<Mostrar.Application.Files.IFileStore>().OpenRead("documents/quotations/QT-0001/QT-0001-v1.pdf"))
        {
            Assert.True(kept.Length > 1000);
        }

        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/quotations/{draft.Id}/pdf"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/quotations/{draft.Id}/share"))).StatusCode);

        // The Send box texts come from Settings → Templates with every blank filled in.
        var share = (await owner.GetFromJsonAsync<QuotationShareDto>(Uri($"/api/quotations/{draft.Id}/share")))!;
        Assert.Equal("9847012399", share.Mobile);
        Assert.Contains("/api/public/quotations/", share.Link, StringComparison.Ordinal);
        Assert.Contains(share.Link, share.WhatsAppText, StringComparison.Ordinal);
        Assert.Contains("Lakshmi Jewellers", share.WhatsAppText, StringComparison.Ordinal);
        Assert.Contains("QT/0001", share.EmailSubject, StringComparison.Ordinal);
        Assert.Contains("₹15,104.00", share.EmailBody, StringComparison.Ordinal); // 12,800 + 18% = 15,104
        Assert.DoesNotContain("{", share.WhatsAppText + share.EmailSubject + share.EmailBody, StringComparison.Ordinal);
        var link = Uri(new Uri(share.Link).PathAndQuery);

        // Not sent yet: no PDF for the customer. Sent: the PDF, kept out of caches.
        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(link)).StatusCode);
        var sent = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{draft.Id}/send", Action(draft));
        using (var open = await anyone.GetAsync(link))
        {
            Assert.Equal(HttpStatusCode.OK, open.StatusCode);
            Assert.Equal("application/pdf", open.Content.Headers.ContentType?.MediaType);
            Assert.True(open.Headers.CacheControl?.NoStore);
        }

        // Revised: the old link says so; the new version has its own link, live once sent. Past Valid till: expired.
        var v2 = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{draft.Id}/revise", Action(sent));
        using (var replaced = await anyone.GetAsync(link))
        {
            Assert.Equal(HttpStatusCode.Gone, replaced.StatusCode);
            Assert.Contains("replaced by a newer version", await replaced.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        var link2 = Uri(new Uri((await owner.GetFromJsonAsync<QuotationShareDto>(Uri($"/api/quotations/{v2.Id}/share")))!.Link).PathAndQuery);
        Assert.NotEqual(link, link2);
        await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{v2.Id}/send", Action(v2));
        Assert.Equal(HttpStatusCode.OK, (await anyone.GetAsync(link2)).StatusCode);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Quotations.IgnoreQueryFilters().Where(q => q.Id == v2.Id).ExecuteUpdateAsync(u => u.SetProperty(q => q.ValidTill, Today.AddDays(-1)));
        }

        using (var expired = await anyone.GetAsync(link2))
        {
            Assert.Equal(HttpStatusCode.Gone, expired.StatusCode);
            Assert.Contains("expired", await expired.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(Uri($"/{QuotationLinks.PublicPath}{new string('x', 43)}"))).StatusCode);
    }

    /// <summary>Task 1.10 "Done when": Rev A → changes asked → Rev B → approved, and the quotation shows the approved design.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Design_revisions_go_from_Rev_A_to_an_approved_Rev_B(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        var bust = await ProductAsync(owner, s, "BUST-1", 3200m);
        var customer = await CustomerAsync(owner, "Lakshmi Jewellers");
        var q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, "/api/quotations",
            Request(s, customer.Id, null, "32", [ProductLine(bust.Variants[0].Id, 4, 0m)], []));
        var path = $"/api/quotations/{q.Id}/designs";

        // Rev A: In design → sent for approval → the customer asks for changes.
        var a = await SendAsync<QuotationDesignDto>(owner, HttpMethod.Post, path, new { });
        Assert.Equal(("A", "InDesign"), (a.Revision, a.Status));
        var sentA = await SendAsync<QuotationDesignDto>(owner, HttpMethod.Post, $"{path}/{a.Id}/send", new QuotationDesignActionRequest(null, null, null, a.Version));
        Assert.Equal("SentForApproval", sentA.Status);
        Assert.Equal(Today, sentA.SentOn);
        Assert.False(sentA.CanDelete);
        var changesA = await SendAsync<QuotationDesignDto>(owner, HttpMethod.Post, $"{path}/{a.Id}/ask-changes", new QuotationDesignActionRequest("Make the stand taller", null, null, sentA.Version));
        Assert.Equal(("ChangesAsked", "Make the stand taller"), (changesA.Status, changesA.Feedback));

        // Rev B: approving needs a name; the approval is kept; a stale version is refused.
        var b = await SendAsync<QuotationDesignDto>(owner, HttpMethod.Post, path, new { });
        Assert.Equal("B", b.Revision);
        var sentB = await SendAsync<QuotationDesignDto>(owner, HttpMethod.Post, $"{path}/{b.Id}/send", new QuotationDesignActionRequest(null, null, null, b.Version));
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"{path}/{b.Id}/approve"), new QuotationDesignActionRequest(null, " ", null, sentB.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Uri($"{path}/{b.Id}/approve"), new QuotationDesignActionRequest(null, "Lakshmi", null, b.Version))).StatusCode);
        var approvedB = await SendAsync<QuotationDesignDto>(owner, HttpMethod.Post, $"{path}/{b.Id}/approve", new QuotationDesignActionRequest(null, "Lakshmi", Today, sentB.Version));
        Assert.Equal(("Approved", "Lakshmi", (DateOnly?)Today), (approvedB.Status, approvedB.ApprovedBy, approvedB.ApprovedOn));

        // The panel lists newest first with the customer's contacts; Rev A cannot be approved from "Changes asked".
        var list = (await owner.GetFromJsonAsync<QuotationDesignListDto>(Uri(path)))!;
        Assert.Equal(["B", "A"], list.Items.Select(d => d.Revision));
        Assert.Contains("Mr Suresh Menon", list.ContactNames);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"{path}/{a.Id}/approve"), new QuotationDesignActionRequest(null, "Lakshmi", null, changesA.Version))).StatusCode);

        // The approved design prints on the PDF; un-approving takes it away again (and a revised version shares the panel).
        using (var pdf = await owner.GetAsync(Uri($"/api/quotations/{q.Id}/pdf")))
        {
            Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
        }

        var unapproved = await SendAsync<QuotationDesignDto>(owner, HttpMethod.Post, $"{path}/{b.Id}/unapprove", new QuotationDesignActionRequest(null, null, null, approvedB.Version));
        Assert.Equal(("SentForApproval", (string?)null), (unapproved.Status, unapproved.ApprovedBy));

        // A never-sent revision can be deleted; its letter is not reused.
        var c = await SendAsync<QuotationDesignDto>(owner, HttpMethod.Post, path, new { });
        Assert.Equal("C", c.Revision);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"{path}/{c.Id}"))).StatusCode);
        Assert.Equal("D", (await SendAsync<QuotationDesignDto>(owner, HttpMethod.Post, path, new { })).Revision);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"{path}/{a.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/quotations/{q.Id}"))).StatusCode); // revisions first

        // Rights: Accounts can look but not change; a Salesperson cannot see the Owner's quotation.
        Assert.Equal(HttpStatusCode.OK, (await accounts.GetAsync(Uri(path))).StatusCode);
        Assert.False((await accounts.GetFromJsonAsync<QuotationDesignListDto>(Uri(path)))!.CanEdit);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri(path), new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri(path))).StatusCode);

        // The story is in the quotation's Activity.
        var lines = (await owner.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/quotation/{q.Id}/activity")))!.Items.Select(x => x.Text).ToList();
        Assert.Contains("Design Rev A: In design → Sent for approval", lines);
        Assert.Contains(lines, t => t.StartsWith("Design Rev B: Sent for approval → Approved (by Lakshmi", StringComparison.Ordinal));
    }

    /// <summary>Task 1.11 "Done when": alerts reach the right people, clear by themselves, and switching one off stops it.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_bell_shows_follow_up_quote_and_design_alerts_for_the_right_people(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        var bust = await ProductAsync(owner, s, "BUST-1", 3200m);
        var lead = await LeadAsync(sales, "Ruby Jewels", "9847012345");
        var q = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", Request(s, null, lead.Id, "33", [ProductLine(bust.Variants[0].Id, 1, 0m)], []));
        q = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{q.Id}/send", Action(q));
        var design = await SendAsync<QuotationDesignDto>(sales, HttpMethod.Post, $"/api/quotations/{q.Id}/designs", new { });
        await SendAsync<QuotationDesignDto>(sales, HttpMethod.Post, $"/api/quotations/{q.Id}/designs/{design.Id}/send", new QuotationDesignActionRequest(null, null, null, design.Version));

        // Nothing is due yet (follow-up tomorrow, quote valid 15 days, design sent today).
        await RefreshAsync(api, s);
        Assert.Empty((await BellAsync(sales)).Items);

        // Now: follow-up 2 days late, quote ends tomorrow (2 days before rule), design waiting 4 days.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Leads.IgnoreQueryFilters().Where(l => l.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(l => l.NextFollowUpDate, Today.AddDays(-2)));
            await db.Quotations.IgnoreQueryFilters().Where(x => x.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(x => x.ValidTill, Today.AddDays(1)));
            await db.QuotationDesigns.IgnoreQueryFilters().Where(d => d.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(d => d.SentOn, Today.AddDays(-4)));
        }

        await RefreshAsync(api, s);
        var mine = await BellAsync(sales);
        Assert.Equal(3, mine.Unread);
        Assert.Contains(mine.Items, a => a.Kind == "FollowUpDue" && a.Text == "Ruby Jewels: follow-up 2 days late" && a.Path == $"/leads/{lead.Id}");
        Assert.Contains(mine.Items, a => a.Kind == "QuoteExpiring" && a.Text.StartsWith("QT/0001: valid for 1 day more", StringComparison.Ordinal) && a.Path == $"/quotations/{q.Id}");
        Assert.Contains(mine.Items, a => a.Kind == "DesignWaiting" && a.Text == "QT/0001 Rev A: no answer for 4 days");

        // The Owner gets only the design alert (role recipient); Accounts gets nothing; nobody reads someone else's.
        Assert.Equal(["DesignWaiting"], (await BellAsync(owner)).Items.Select(a => a.Kind));
        Assert.Empty((await BellAsync(accounts)).Items);
        Assert.Equal(HttpStatusCode.NotFound, (await accounts.PostAsync(Uri($"/api/alerts/{mine.Items[0].Id}/read"), null)).StatusCode);

        // Read one, then all; a second hourly run keeps them read and adds nothing new.
        Assert.Equal(HttpStatusCode.NoContent, (await sales.PostAsync(Uri($"/api/alerts/{mine.Items[0].Id}/read"), null)).StatusCode);
        Assert.Equal(2, (await BellAsync(sales)).Unread);
        await RefreshAsync(api, s);
        Assert.Equal((2, 3), ((await BellAsync(sales)).Unread, (await BellAsync(sales)).Items.Count));
        Assert.Equal(HttpStatusCode.NoContent, (await sales.PostAsync(Uri("/api/alerts/read-all"), null)).StatusCode);
        Assert.Equal(0, (await BellAsync(sales)).Unread);

        // One more day late: same alert, new wording, unread again.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Leads.IgnoreQueryFilters().Where(l => l.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(l => l.NextFollowUpDate, Today.AddDays(-3)));
        }

        await RefreshAsync(api, s);
        var again = await BellAsync(sales);
        Assert.Equal((1, 3), (again.Unread, again.Items.Count));
        Assert.Equal("Ruby Jewels: follow-up 3 days late", again.Items[0].Text);

        // Clearing by itself: the follow-up is done (date moved on), the design is approved.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Leads.IgnoreQueryFilters().Where(l => l.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(l => l.NextFollowUpDate, Today.AddDays(5)));
            await db.QuotationDesigns.IgnoreQueryFilters().Where(d => d.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(d => d.Status, DesignStatus.Approved));
        }

        await RefreshAsync(api, s);
        Assert.Equal(["QuoteExpiring"], (await BellAsync(sales)).Items.Select(a => a.Kind));
        Assert.Empty((await BellAsync(owner)).Items);

        // Switching the alert off in Settings stops it (and clears what is open).
        await using (var db = await databases.CreateContextAsync(provider))
        {
            var rule = await db.AlertRules.IgnoreQueryFilters().SingleAsync(r => r.CompanyId == s.Company.CompanyId && r.Kind == AlertKind.QuoteExpiring);
            rule.Update(false, true, false, false, rule.Days, false);
            await db.SaveChangesAsync();
        }

        await RefreshAsync(api, s);
        Assert.Empty((await BellAsync(sales)).Items);
    }

    private static async Task RefreshAsync(WebApplicationFactory<Program> api, Setup s)
    {
        await using var scope = api.Services.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<JobCompany>().CompanyId = s.Company.CompanyId;
        await scope.ServiceProvider.GetRequiredService<IAlertService>().RefreshAsync(CancellationToken.None);
    }

    private static Task<MyAlertsDto> BellAsync(HttpClient client) => client.GetFromJsonAsync<MyAlertsDto>(Uri("/api/alerts"))!;

    // ---- helpers ----

    private sealed record Setup(TestCompany Company, long Category, long Nos, long Hsn, long Gst);

    private static SaveQuotationRequest Request(Setup s, long? customerId, long? leadId, string placeOfSupply,
        IReadOnlyList<SaveQuotationLineRequest> lines, IReadOnlyList<SaveQuotationChargeRequest> charges) =>
        new(customerId, leadId, null, Today.AddDays(15), placeOfSupply, null, "Terms", null, lines, charges, null);

    private static SaveQuotationLineRequest ProductLine(long variantId, decimal quantity, decimal discount) =>
        new(variantId, null, null, null, quantity, null, null, discount, null, null);

    private static SaveQuotationLineRequest TypedLine(Setup s, string description, decimal quantity, decimal rate, decimal discount) =>
        new(null, description, null, null, quantity, s.Nos, rate, discount, s.Gst, null);

    /// <summary>The editor sends back what it loaded.</summary>
    private static SaveQuotationRequest Save(Setup s, QuotationDto q) =>
        new(null, null, q.ShowroomId, q.ValidTill, q.PlaceOfSupply, q.AssignedToId, q.Terms, q.Notes,
            [.. q.Lines.Select(l => new SaveQuotationLineRequest(l.ProductVariantId, l.Description, l.FinishId, l.ColourId, l.Quantity,
                l.UnitId ?? s.Nos, l.Rate, l.DiscountPercent, l.TaxRateId, null))],
            [.. q.Charges.Select(c => new SaveQuotationChargeRequest(c.Description, c.Rate, c.TaxRateId))],
            q.Version);

    private static QuotationActionRequest Action(QuotationDto q) => new(null, q.Version);

    private static SaveProductRequest SaveProduct(ProductDto p) =>
        new(p.Code, p.Name, p.CategoryId, p.ModelId, p.UnitId, p.HsnCodeId, p.TaxRateId, p.Description, p.FinishIds, p.ColourIds, p.IsActive,
            [.. p.Variants.Select(v => new SaveVariantRequest(v.Id, v.Label, v.LengthMm, v.WidthMm, v.HeightMm, v.SalePrice, v.CostPrice, v.IsActive))], p.Version);

    private static Task<ProductDto> ProductAsync(HttpClient owner, Setup s, string code, decimal price) =>
        SendAsync<ProductDto>(owner, HttpMethod.Post, "/api/products", new SaveProductRequest(code, code, s.Category, null, s.Nos, s.Hsn, s.Gst, null, null, null, true,
            [new SaveVariantRequest(null, "Standard", null, null, null, price, null, true)], null));

    private static async Task<LeadDto> LeadAsync(HttpClient client, string name, string mobile)
    {
        var source = (await client.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!.Sources[0].Id;
        return await SendAsync<LeadDto>(client, HttpMethod.Post, "/api/leads",
            new SaveLeadRequest(source, name, "Mr Raju", mobile, null, "Coimbatore", "33", null, null, Today.AddDays(1), null));
    }

    private static Task<CustomerDto> CustomerAsync(HttpClient client, string name) =>
        SendAsync<CustomerDto>(client, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest(name, null, null, "MG Road", null, "Thrissur", null, "32", null, 30, null, true, null),
            new SaveContactRequest("Mr Suresh Menon", "Proprietor", "9847012399", null, true, null),
            new SaveShowroomRequest("Main showroom", "MG Road", null, "Thrissur", null, "32", null, null, null)));

    private static Task<QuotationDto> GetAsync(HttpClient client, long id) => client.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{id}"))!;

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object body)
    {
        using var message = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body, body.GetType()) };
        using var response = await client.SendAsync(message);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private static async Task<PagedResult<QuotationListItemDto>> ListAsync(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<PagedResult<QuotationListItemDto>>(Uri(path)))!;

    private static async Task ExpectFieldErrorAsync(Task<HttpResponseMessage> call, string field)
    {
        using var response = await call;
        Assert.True(response.StatusCode == HttpStatusCode.BadRequest, await response.Content.ReadAsStringAsync());
        Assert.Contains(field, (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys, StringComparer.OrdinalIgnoreCase);
    }

    private async Task<Setup> SetUpAsync(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider);
        MasterSeeder.AddStartingItems(db, company.CompanyId);
        var rate = new TaxRate(company.CompanyId, 18m, 1, true);
        var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
        db.TaxRates.Add(rate);
        db.HsnCodes.Add(hsn);
        await db.SaveChangesAsync();
        var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
        return new Setup(company, items.First(m => m.List == MasterList.ProductCategory).Id, items.Single(m => m.List == MasterList.Unit && m.Name == "Nos").Id, hsn.Id, rate.Id);
    }

    private async Task<WebApplicationFactory<Program>> StartApiAsync(DatabaseProvider provider)
    {
        var settings = await databases.GetAsync(provider);
        return new TestApiFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:Provider", settings.Provider.ToString());
            builder.UseSetting("Database:ConnectionString", settings.ConnectionString);
            builder.UseSetting("Auth:SignInPerMinute", "1000");
        });
    }

    private static async Task<HttpClient> SignInAsync(WebApplicationFactory<Program> api, User user)
    {
        var client = api.CreateClient();
        using var response = await client.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(user.Email, TestCompany.Password, false));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return client;
    }

    private static Uri Uri(string path) => new(path, UriKind.Relative);
}
