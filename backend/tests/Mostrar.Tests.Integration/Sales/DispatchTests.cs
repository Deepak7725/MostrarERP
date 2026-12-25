using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Dashboard;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Records;
using Mostrar.Application.Reports;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Production;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Sales;

/// <summary>
/// Phase 4 exit check and task 5.1 "Done when", on both databases: one full cycle order → job cards → challans (part delivery) →
/// installation → invoice → payment. Dispatched → Delivered → Installed → Closed moves the order, the challan prints, and
/// Outstanding and the dashboard show the right figures at each money step.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class DispatchTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);
    private static readonly byte[] PngHead = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 1, 2, 3];

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Full_cycle_from_order_to_closed(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        using var sales = await SignInAsync(api, s.Company.Salesperson);

        var customer = await SendAsync<CustomerDto>(owner, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest("Coimbatore Gold House", null, null, "Cross Cut Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
            new SaveContactRequest("Mr Ravi Kumar", "Proprietor", "98430" + Random.Shared.Next(10000, 99999), null, true, null),
            new SaveShowroomRequest("Main showroom", "Cross Cut Road", null, "Coimbatore", null, "33", null, null, null)));
        var showroom = (await owner.GetFromJsonAsync<CustomerDto>(Uri($"/api/customers/{customer.Id}")))!.Showrooms.Single().Id;
        var q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, "/api/quotations", new SaveQuotationRequest(customer.Id, null, null, Today.AddDays(15), "33", null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 4, s.Nos, 10000m, 0m, s.Gst, s.Hsn)], [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst)], null));
        q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
        var order = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), true, null, q.Version));

        // Two job cards; only the first is packed.
        JobCardComponentRequest[] parts = [new("Base", "120 × 45 × 90", 1, "MDF 18 mm", "Navy velvet", null)];
        var job1 = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", new CreateJobCardRequest(order.Id, "Counter 1", Today.AddDays(10), null, parts));
        var job2 = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", new CreateJobCardRequest(order.Id, "Counter 2", Today.AddDays(10), null, parts));
        job1 = await PackAsync(owner, job1);
        Assert.Equal("InProduction", await OrderStatusAsync(owner, order.Id));

        var options = (await owner.GetFromJsonAsync<DispatchOptionsDto>(Uri($"/api/challans/order/{order.Id}")))!;
        Assert.Equal(job1.Id, Assert.Single(options.PackedJobs).JobCardId);
        Assert.True(options.CanNewChallan);
        Assert.False(options.CanPlanInstallation);
        Assert.Equal(2, options.JobsLeft);

        // Rights: the Salesperson only views their own; Accounts views all but cannot make one.
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri("/api/challans"), Challan(order.Id, showroom, job1.Id))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/challans"), Challan(order.Id, showroom, job2.Id))).StatusCode); // not packed
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/challans"), Challan(order.Id, showroom, job1.Id) with { DriverPhone = "123" })).StatusCode);

        var c1 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, showroom, job1.Id));
        Assert.StartsWith("DC/", c1.Number);
        Assert.Equal("Ready", c1.Status);
        Assert.Equal("9843012345", c1.DriverPhone);
        Assert.Equal([1, 2], c1.Packages.Select(p => p.BoxNumber));
        Assert.Equal("Main showroom", c1.DeliverTo);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/challans"), Challan(order.Id, showroom, job1.Id))).StatusCode); // already on c1
        Assert.Equal(0, (await sales.GetFromJsonAsync<PagedResult<ChallanListItemDto>>(Uri("/api/challans")))!.Total);
        Assert.Equal(1, (await accounts.GetFromJsonAsync<PagedResult<ChallanListItemDto>>(Uri("/api/challans")))!.Total);

        // The challan prints.
        var pdf = await owner.GetByteArrayAsync(Uri($"/api/challans/{c1.Id}/pdf"));
        Assert.Equal("%PDF"u8.ToArray(), pdf[..4]);

        // Part delivery: c1 goes, job 1 is Done, the order waits for job 2.
        c1 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, $"/api/challans/{c1.Id}/dispatch", new ChallanActionRequest(c1.Version));
        Assert.Equal("Dispatched", c1.Status);
        Assert.Equal(Today, c1.DispatchedOn);
        Assert.Equal(nameof(JobCardStatus.Done), (await owner.GetFromJsonAsync<JobCardDto>(Uri($"/api/job-cards/{job1.Id}")))!.Status);
        Assert.Equal("InProduction", await OrderStatusAsync(owner, order.Id));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/challans/{c1.Id}"))).StatusCode);

        // Transport details still change after dispatch; the job cards and date do not.
        c1 = await SendAsync<ChallanDto>(owner, HttpMethod.Put, $"/api/challans/{c1.Id}", Challan(order.Id, null, job1.Id) with { VehicleNumber = "tn 38 cd 4321", Version = c1.Version });
        Assert.Equal("TN 38 CD 4321", c1.VehicleNumber);
        Assert.Equal(showroom, c1.ShowroomId);

        job2 = await PackAsync(owner, job2);
        Assert.Equal("Ready", await OrderStatusAsync(owner, order.Id));
        var c2 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, showroom, job2.Id));
        c2 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, $"/api/challans/{c2.Id}/dispatch", new ChallanActionRequest(c2.Version));
        Assert.Equal("Dispatched", await OrderStatusAsync(owner, order.Id));

        // Delivered: date not in the future, receiver required; then nothing changes any more.
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/challans/{c2.Id}/deliver"), new DeliverChallanRequest(Today.AddDays(1), "Ravi", c2.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/challans/{c2.Id}/deliver"), new DeliverChallanRequest(Today, " ", c2.Version))).StatusCode);
        c2 = await SendAsync<ChallanDto>(owner, HttpMethod.Post, $"/api/challans/{c2.Id}/deliver", new DeliverChallanRequest(Today, "Mr Ravi Kumar", c2.Version));
        Assert.Equal("Delivered", c2.Status);
        Assert.False(c2.CanEditTransport);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PutAsJsonAsync(Uri($"/api/challans/{c2.Id}"), Challan(order.Id, showroom, job2.Id) with { Version = c2.Version })).StatusCode);
        Assert.Equal("Dispatched", await OrderStatusAsync(owner, order.Id));

        var message = await SendAsync<DispatchMessageDto>(owner, HttpMethod.Post, $"/api/challans/{c2.Id}/message", new { });
        Assert.NotNull(message.Mobile);
        Assert.Contains(order.Number, message.Text, StringComparison.Ordinal);
        Assert.Contains(c2.Number, message.Text, StringComparison.Ordinal);

        // Installation: needs a photo before Done; Done moves the order to Installed.
        Assert.True((await owner.GetFromJsonAsync<DispatchOptionsDto>(Uri($"/api/challans/order/{order.Id}")))!.CanPlanInstallation);
        var visit = await SendAsync<InstallationDto>(owner, HttpMethod.Post, "/api/installations", new SaveInstallationRequest(order.Id, Today, "Murugan", null, null));
        Assert.Equal("Planned", visit.Status);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Uri("/api/installations"), new SaveInstallationRequest(order.Id, Today, null, null, null))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/installations/{visit.Id}/done"),
            new InstallationDoneRequest(Today, "Murugan", "Mr Ravi Kumar", null, visit.Version))).StatusCode);
        await UploadAsync(owner, visit.Id);
        visit = await SendAsync<InstallationDto>(owner, HttpMethod.Post, $"/api/installations/{visit.Id}/done", new InstallationDoneRequest(Today, "Murugan", "Mr Ravi Kumar", "Fitted", visit.Version));
        Assert.Equal("Done", visit.Status);
        Assert.Equal("Installed", await OrderStatusAsync(owner, order.Id));

        // Money (Phase 4 exit check): the installed order waits to be invoiced; the invoice shows on Outstanding and the dashboard.
        Assert.Equal(1, (await DashboardAsync(accounts)).Orders!.NotInvoiced);
        var draft = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id));
        draft = await SendAsync<InvoiceDto>(accounts, HttpMethod.Put, $"/api/invoices/{draft.Id}",
            new SaveInvoiceRequest(draft.InvoiceDate, draft.PlaceOfSupply, [.. draft.Lines.Select(l => new SaveInvoiceLineRequest(l.SalesOrderLineId, l.LeftToBill, l.HsnCode ?? "9965"))], draft.Version));
        var invoice = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
        Assert.Equal(48380m, invoice.Balance); // 4 × ₹10,000 + ₹1,000 transport, 18% GST
        var pdfInvoice = await accounts.GetByteArrayAsync(Uri($"/api/invoices/{invoice.Id}/pdf"));
        Assert.Equal("%PDF"u8.ToArray(), pdfInvoice[..4]);
        var d = await DashboardAsync(accounts);
        Assert.Equal(0, d.Orders!.NotInvoiced);
        Assert.Equal(48380m, d.Outstanding!.Total);
        Assert.Equal(48380m, (await accounts.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding")))!.Totals.Total);
        Assert.Equal("Installed", await OrderStatusAsync(owner, order.Id));

        // Part payment keeps it open; the rest closes the order.
        await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, s.Cash, 20000m, invoice.Id));
        Assert.Equal(28380m, (await DashboardAsync(accounts)).Outstanding!.Total);
        Assert.Equal("Installed", await OrderStatusAsync(owner, order.Id));
        var last = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts/payments", Pay(customer.Id, s.Cash, 28380m, invoice.Id));
        d = await DashboardAsync(accounts);
        Assert.Equal(0m, d.Outstanding!.Total);
        Assert.Equal(48380m, d.Collections);
        Assert.Empty((await accounts.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding")))!.Items);
        Assert.Equal("Paid", (await accounts.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{invoice.Id}")))!.Status);
        Assert.Equal("Closed", await OrderStatusAsync(owner, order.Id));
        Assert.Equal(0, d.Orders!.ByStatus.Sum(x => x.Count)); // a closed order is no longer going

        // The Owner cancels the last receipt: the money is owed again and the order reopens.
        var current = (await owner.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{last.Id}")))!;
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, $"/api/receipts/{last.Id}/cancel", new CancelReceiptRequest("Cheque bounced", current.Version));
        Assert.Equal("Installed", await OrderStatusAsync(owner, order.Id));
        Assert.Equal(28380m, (await DashboardAsync(accounts)).Outstanding!.Total);
    }

    /// <summary>Task F.46: the order follows its job cards whatever happens in between: a hold, a deleted card, or both.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_order_follows_its_jobs_after_a_delete_and_a_resume(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);

        // A packed, B open, hold, delete B, resume: Ready. Then A goes out: Dispatched.
        var (order, a, b) = await TwoJobsAsync(owner, s);
        a = await PackAsync(owner, a);
        await ActAsync(owner, order.Id, "hold");
        (await owner.DeleteAsync(Uri($"/api/job-cards/{b.Id}?version={b.Version}"))).EnsureSuccessStatusCode();
        Assert.Equal("OnHold", await OrderStatusAsync(owner, order.Id));
        await ActAsync(owner, order.Id, "resume");
        Assert.Equal("Ready", await OrderStatusAsync(owner, order.Id));
        await DispatchAsync(owner, order.Id, a.Id);
        Assert.Equal("Dispatched", await OrderStatusAsync(owner, order.Id));

        // A already dispatched and everything paid, B deleted: straight to Closed.
        (order, a, b) = await TwoJobsAsync(owner, s);
        a = await PackAsync(owner, a);
        await DispatchAsync(owner, order.Id, a.Id);
        var invoice = await RaiseAsync(owner, order.Id);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(order.CustomerId, s.Cash, invoice.Balance, invoice.Id));
        Assert.Equal("InProduction", await OrderStatusAsync(owner, order.Id));
        (await owner.DeleteAsync(Uri($"/api/job-cards/{b.Id}?version={b.Version}"))).EnsureSuccessStatusCode();
        Assert.Equal("Closed", await OrderStatusAsync(owner, order.Id));
    }

    /// <summary>Task F.46: two people at the same moment. Neither save may miss what the other one did.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Two_saves_at_once_keep_the_order_and_its_challans_right(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/settings/numbering"))).StatusCode); // makes the counters held below
        HttpStatusCode[] bothSaved = [HttpStatusCode.OK, HttpStatusCode.OK];

        // The last two jobs are packed at once: Ready.
        var (order, a, b) = await TwoJobsAsync(owner, s, installation: true);
        a = await PackAsync(owner, a, last: false);
        b = await PackAsync(owner, b, last: false);
        Task<HttpResponseMessage> Finish(JobCardDto card) => owner.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/finish-stage"), new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal(bothSaved, await databases.AtOnceAsync(provider, HoldJobs, () => Finish(a), () => Finish(b)));
        Assert.Equal("Ready", await OrderStatusAsync(owner, order.Id));

        // The last open job is deleted, or the order put on hold, while the other job is packed: Ready whichever save was first.
        var (order2, c, d) = await TwoJobsAsync(owner, s);
        c = await PackAsync(owner, c, last: false);
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.NoContent], await databases.AtOnceAsync(provider, HoldJobs, () => Finish(c), () => owner.DeleteAsync(Uri($"/api/job-cards/{d.Id}?version={d.Version}"))));
        Assert.Equal("Ready", await OrderStatusAsync(owner, order2.Id));
        var (order3, e, f) = await TwoJobsAsync(owner, s);
        await PackAsync(owner, e);
        f = await PackAsync(owner, f, last: false);
        var open = (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{order3.Id}")))!;
        await databases.AtOnceAsync(provider, async db =>
            {
                await HoldJobs(db);
                await db.SalesOrders.IgnoreQueryFilters().Where(o => o.Id == order3.Id).ExecuteUpdateAsync(x => x.SetProperty(o => o.Version, o => o.Version));
            },
            () => Finish(f), () => owner.PostAsJsonAsync(Uri($"/api/orders/{order3.Id}/hold"), new SalesOrderActionRequest(null, open.Version)));
        if (await OrderStatusAsync(owner, order3.Id) == "OnHold") // the hold was first, so the job could not move
        {
            await ActAsync(owner, order3.Id, "resume");
            (await Finish(f)).EnsureSuccessStatusCode();
        }

        Assert.Equal("Ready", await OrderStatusAsync(owner, order3.Id));

        // Two challans for the same job card: only one is made.
        Task<HttpResponseMessage> Make(long jobId) => owner.PostAsJsonAsync(Uri("/api/challans"), Challan(order.Id, null, jobId));
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await databases.AtOnceAsync(provider, HoldNumbers, () => Make(a.Id), () => Make(a.Id)));

        // The last two challans go out at once: Dispatched.
        var one = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, null, b.Id));
        var list = (await owner.GetFromJsonAsync<PagedResult<ChallanListItemDto>>(Uri("/api/challans")))!;
        var two = (await owner.GetFromJsonAsync<ChallanDto>(Uri($"/api/challans/{list.Items.Single(c => c.Id != one.Id).Id}")))!;
        Task<HttpResponseMessage> Send(ChallanDto c) => owner.PostAsJsonAsync(Uri($"/api/challans/{c.Id}/dispatch"), new ChallanActionRequest(c.Version));
        Assert.Equal(bothSaved, await databases.AtOnceAsync(provider, HoldJobs, () => Send(one), () => Send(two)));
        Assert.Equal("Dispatched", await OrderStatusAsync(owner, order.Id));

        // Installation done while the last payment is saved: Closed.
        var invoice = await RaiseAsync(owner, order.Id);
        var visit = await SendAsync<InstallationDto>(owner, HttpMethod.Post, "/api/installations", new SaveInstallationRequest(order.Id, Today, "Murugan", null, null));
        await UploadAsync(owner, visit.Id);
        Assert.Equal(bothSaved, await databases.AtOnceAsync(provider, async db =>
            {
                await HoldNumbers(db);
                await db.Installations.IgnoreQueryFilters().Where(i => i.Id == visit.Id).ExecuteUpdateAsync(x => x.SetProperty(i => i.Version, i => i.Version));
            },
            () => owner.PostAsJsonAsync(Uri($"/api/installations/{visit.Id}/done"), new InstallationDoneRequest(Today, "Murugan", "Mr Ravi", null, visit.Version)),
            () => owner.PostAsJsonAsync(Uri("/api/receipts/payments"), Pay(order.CustomerId, s.Cash, invoice.Balance, invoice.Id))));
        Assert.Equal("Closed", await OrderStatusAsync(owner, order.Id));

        Task HoldJobs(AppDbContext db) => db.JobCards.IgnoreQueryFilters().Where(j => j.CompanyId == s.Company.CompanyId)
            .ExecuteUpdateAsync(x => x.SetProperty(j => j.Version, j => j.Version));
        Task HoldNumbers(AppDbContext db) => db.NumberCounters.IgnoreQueryFilters().Where(c => c.CompanyId == s.Company.CompanyId)
            .ExecuteUpdateAsync(x => x.SetProperty(c => c.Version, c => c.Version));
    }

    /// <summary>Task F.46: the boxes changed on one phone; the other phone cannot send the challan it still sees.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Two_phones_on_one_challan_the_second_is_refused(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var (order, a, _) = await TwoJobsAsync(owner, s);
        a = await PackAsync(owner, a);
        var challan = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, null, a.Id));
        await SendAsync<ChallanDto>(owner, HttpMethod.Put, $"/api/challans/{challan.Id}", Challan(order.Id, null, a.Id) with { Packages = ["One big crate"], Version = challan.Version });
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Uri($"/api/challans/{challan.Id}/dispatch"), new ChallanActionRequest(challan.Version))).StatusCode);
        challan = (await owner.GetFromJsonAsync<ChallanDto>(Uri($"/api/challans/{challan.Id}")))!;
        Assert.Equal(("Ready", "One big crate"), (challan.Status, Assert.Single(challan.Packages).Contents));

        // The last Done is undone after the challan was made: the job cannot leave unpacked.
        a = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{a.Id}/undo-move", new JobCardMoveRequest(a.Version, null, null));
        Assert.Equal("InProduction", a.Status);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/challans/{challan.Id}/dispatch"), new ChallanActionRequest(challan.Version))).StatusCode);
    }

    /// <summary>
    /// Task F.47: the customer walks away after production started. Only the Owner may cancel, and only while nothing is dispatched
    /// or invoiced; the work stops, material can still come back, and the quotation gets a new version.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_owner_cancels_a_started_order_and_the_quotation_can_be_revised(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        Task<SalesOrderDto> OrderAsync(HttpClient who, long id) => who.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{id}"))!;
        Task<QuotationDto> QuoteAsync(long id) => sales.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{id}"))!;
        SalesOrderActionRequest Cancel(SalesOrderDto o, string? outcome = null) => new("Customer walked away", o.Version, outcome);

        var (order, a, b) = await TwoJobsAsync(owner, s, person: s.Company.Salesperson.Id);
        long board;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            board = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == s.Company.CompanyId && m.List == MasterList.MaterialCategory).Select(m => m.Id).FirstAsync();
        }

        var mdf = await SendAsync<MaterialDto>(owner, HttpMethod.Post, "/api/materials", new SaveMaterialRequest("MDF", "MDF board", board, s.Nos, null, null, null, null, true, 10m, 100m, Today, null));
        var move = new JobStockMoveRequest([new(mdf.Id, 2m)], null);
        await SendAsync<JobMaterialsDto>(owner, HttpMethod.Post, $"/api/job-cards/{a.Id}/materials/issue", move);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order.Id, Today, s.Cash, null, null, 5000m));
        a = await PackAsync(owner, a);
        var challan = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, null, a.Id)); // made, not sent

        // While the order lives its quotation stays as it is, and a salesperson cannot cancel started work.
        var quote = await QuoteAsync(order.QuotationId);
        Assert.Equal(("Converted", false), (quote.Status, quote.CanRevise));
        using (var refused = await sales.PostAsJsonAsync(Uri($"/api/quotations/{quote.Id}/revise"), new QuotationActionRequest(null, quote.Version)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, refused.StatusCode);
            Assert.Contains("Cancel the order first", await refused.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        var theirs = await OrderAsync(sales, order.Id);
        Assert.Equal(("InProduction", false), (theirs.Status, theirs.CanCancel));
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri($"/api/orders/{order.Id}/cancel"), Cancel(theirs, "Refund"))).StatusCode);

        var live = await OrderAsync(owner, order.Id);
        Assert.True(live.CanCancel);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/orders/{order.Id}/cancel"), Cancel(live))).StatusCode); // money received: refund or credit?
        var cancelled = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{order.Id}/cancel", Cancel(live, "Refund"));
        Assert.Equal(("Cancelled", false), (cancelled.Status, cancelled.CanCancel));

        // The work has stopped: off the board and the reports, no move, no material out, no dispatch; material may come back.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{b.Id}/start"), new JobCardMoveRequest(b.Version, null, null))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{b.Id}/materials/issue"), move)).StatusCode);
        Assert.False((await owner.GetFromJsonAsync<JobMaterialsDto>(Uri($"/api/job-cards/{b.Id}/materials")))!.CanIssue);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/challans/{challan.Id}/dispatch"), new ChallanActionRequest(challan.Version))).StatusCode);
        Assert.False((await owner.GetFromJsonAsync<ChallanDto>(Uri($"/api/challans/{challan.Id}")))!.CanDispatch);
        await SendAsync<JobMaterialsDto>(owner, HttpMethod.Post, $"/api/job-cards/{a.Id}/materials/return", move);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.JobCards.IgnoreQueryFilters().Where(j => j.Id == b.Id).ExecuteUpdateAsync(x => x.SetProperty(j => j.TargetDate, Today.AddDays(-5)));
        }

        foreach (var report in new[] { "jobs-by-stage", "job-delays" })
        {
            Assert.Empty((await owner.GetFromJsonAsync<ReportResultDto>(Uri($"/api/reports/{report}")))!.Rows);
        }

        // Deleting the card never started does not bring the order back.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/job-cards/{b.Id}?version={b.Version}"))).StatusCode);
        Assert.Equal("Cancelled", await OrderStatusAsync(owner, order.Id));

        // The quotation gets a new version, once, and that one becomes a new order.
        quote = await QuoteAsync(quote.Id);
        Assert.Equal(("Converted", true), (quote.Status, quote.CanRevise));
        var v2 = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{quote.Id}/revise", new QuotationActionRequest(null, quote.Version));
        Assert.Equal((2, "Draft"), (v2.VersionNumber, v2.Status));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PostAsJsonAsync(Uri($"/api/quotations/{quote.Id}/revise"), new QuotationActionRequest(null, quote.Version))).StatusCode);
        v2 = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{v2.Id}/send", new QuotationActionRequest(null, v2.Version));
        v2 = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{v2.Id}/customer-approved", new QuotationActionRequest(null, v2.Version));
        var again = await SendAsync<SalesOrderDto>(sales, HttpMethod.Post, $"/api/orders/from-quotation/{v2.Id}", new ConvertToOrderRequest(Today.AddDays(30), false, null, v2.Version));
        Assert.Equal(("Confirmed", 2), (again.Status, again.QuotationVersion));
    }

    /// <summary>Task F.47: goods gone out or an invoice raised rule out a cancel; on hold and Ready do not; dispatch and cancel at once: one of them.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_started_order_with_goods_out_or_an_invoice_is_not_cancelled(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        async Task<HttpResponseMessage> CancelAsync(long orderId)
        {
            var o = (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{orderId}")))!;
            return await owner.PostAsJsonAsync(Uri($"/api/orders/{orderId}/cancel"), new SalesOrderActionRequest("Customer walked away", o.Version));
        }

        // Part of the goods out: the order is still In production.
        var (part, a, _) = await TwoJobsAsync(owner, s);
        a = await PackAsync(owner, a);
        await DispatchAsync(owner, part.Id, a.Id);
        Assert.Equal("InProduction", await OrderStatusAsync(owner, part.Id));
        using (var refused = await CancelAsync(part.Id))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, refused.StatusCode);
            Assert.Contains("already dispatched", await refused.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        // Invoiced.
        var (billed, c, d) = await TwoJobsAsync(owner, s);
        await PackAsync(owner, c);
        await RaiseAsync(owner, billed.Id);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await CancelAsync(billed.Id)).StatusCode);

        // On hold from In production, and Ready: yes.
        var (held, e, _) = await TwoJobsAsync(owner, s);
        await PackAsync(owner, e, last: false);
        await ActAsync(owner, held.Id, "hold");
        Assert.Equal(HttpStatusCode.OK, (await CancelAsync(held.Id)).StatusCode);
        var (ready, f, g) = await TwoJobsAsync(owner, s);
        f = await PackAsync(owner, f);
        g = await PackAsync(owner, g);
        var challan = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(ready.Id, null, f.Id));

        // Sent and cancelled at the same moment: exactly one wins.
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.UnprocessableEntity], await databases.AtOnceAsync(provider,
            db => db.JobCards.IgnoreQueryFilters().Where(j => j.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(x => x.SetProperty(j => j.Version, j => j.Version)),
            () => owner.PostAsJsonAsync(Uri($"/api/challans/{challan.Id}/dispatch"), new ChallanActionRequest(challan.Version)),
            () => CancelAsync(ready.Id)));
    }

    /// <summary>Task F.47: the dashboard's "Not yet invoiced" and the list it opens count the same orders.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Not_yet_invoiced_opens_exactly_the_orders_it_counts(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        async Task<SalesOrderDto> ReadyAsync(bool send)
        {
            var (order, a, b) = await TwoJobsAsync(owner, s);
            foreach (var card in new[] { a, b })
            {
                await PackAsync(owner, card);
                if (send)
                {
                    await DispatchAsync(owner, order.Id, card.Id);
                }
            }

            return order;
        }

        var ready = await ReadyAsync(send: false);
        var sent = await ReadyAsync(send: true);
        var billed = await ReadyAsync(send: false);
        await RaiseAsync(owner, billed.Id);
        await TwoJobsAsync(owner, s); // Confirmed: nothing to bill yet

        // Part of the sent order is billed: still something left.
        var draft = await SendAsync<InvoiceDto>(owner, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(sent.Id));
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.InvoiceLines.IgnoreQueryFilters().Where(l => l.InvoiceId == draft.Id).ExecuteUpdateAsync(x => x.SetProperty(l => l.Quantity, 1m));
        }

        await SendAsync<InvoiceDto>(owner, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));

        // An invoice that was cancelled bills nothing.
        var undone = await ReadyAsync(send: false);
        var wrong = await RaiseAsync(owner, undone.Id);
        await SendAsync<InvoiceDto>(owner, HttpMethod.Post, $"/api/invoices/{wrong.Id}/cancel", new CancelInvoiceRequest("Wrong GSTIN", wrong.Version));

        var list = (await owner.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders?status=ToBill")))!;
        Assert.Equal([undone.Id, sent.Id, ready.Id], list.Items.Select(o => o.Id));
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/orders/export?status=ToBill&columns=number"))).StatusCode);
        Assert.Equal(list.Total, (await DashboardAsync(owner)).Orders!.NotInvoiced);
    }

    /// <summary>
    /// Task H.2: an order sent in part is found under Not yet invoiced until what was sent is billed, the challan says what was sent, and
    /// the draft invoice shows it beside each line without changing what is billed.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_part_sent_order_is_found_and_billed_by_what_was_sent(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var (first, _, _) = await TwoJobsAsync(owner, s);
        var q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, "/api/quotations", new SaveQuotationRequest(first.CustomerId, null, null, Today.AddDays(15), "33", null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 4, s.Nos, 10000m, 0m, s.Gst, s.Hsn), new SaveQuotationLineRequest(null, "Ring tray", null, null, 2, s.Nos, 500m, 0m, s.Gst, s.Hsn)],
            [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst)], null));
        q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        q = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
        var order = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), false, null, q.Version));
        var (counter, tray, transport) = (order.Lines[0].Id, order.Lines[1].Id, order.Charges[0].Id);

        // A component points at a goods line of its own order only; the link comes back with the card and goes when it is left out.
        CreateJobCardRequest Card(string title, params JobCardComponentRequest[] parts) => new(order.Id, title, Today.AddDays(10), null, parts);
        foreach (var wrong in new[] { transport, first.Lines[0].Id, 0 })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/job-cards"), Card("Wrong", new JobCardComponentRequest("Counter", null, 1, null, null, null, wrong)))).StatusCode);
        }

        var a = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", Card("Counters 1 and 2",
            new JobCardComponentRequest("Counter set", "120 × 45", 2, "MDF 18 mm", "Navy velvet", "Mind the edges", counter)));
        Assert.Equal([counter], a.Components.Select(c => c.OrderLineId));
        var b = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", Card("The rest", new JobCardComponentRequest("Counter set", null, 2, null, null, null)));
        SaveJobCardRequest Rest(params JobCardComponentRequest[] parts) => new(b.Title, b.TargetDate, null, parts, b.Version);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync(Uri($"/api/job-cards/{b.Id}"), Rest(new JobCardComponentRequest("Counter", null, 1, null, null, null, transport)))).StatusCode);
        b = await SendAsync<JobCardDto>(owner, HttpMethod.Put, $"/api/job-cards/{b.Id}", Rest(new("Counter set", null, 2, null, null, null, counter), new("Ring tray", null, 2, null, null, null, tray)));
        Assert.Equal([counter, tray], b.Components.Select(c => c.OrderLineId));

        // Packed is not sent.
        await PackAsync(owner, a);
        Assert.Empty(await ToBillAsync(owner));
        var packed = Assert.Single((await owner.GetFromJsonAsync<DispatchOptionsDto>(Uri($"/api/challans/order/{order.Id}")))!.PackedJobs);
        Assert.Equal([new("Counter set", "120 × 45", "Navy velvet", 2, "Nos")], packed.Components);
        var challan = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, null, a.Id));
        Assert.Empty(await ToBillAsync(owner));
        challan = await SendAsync<ChallanDto>(owner, HttpMethod.Post, $"/api/challans/{challan.Id}/dispatch", new ChallanActionRequest(challan.Version));
        Assert.Equal(packed.Components, Assert.Single(challan.Jobs).Components);
        var paper = await owner.GetByteArrayAsync(Uri($"/api/challans/{challan.Id}/pdf"));
        Assert.Equal("%PDF"u8.ToArray(), paper[..4]);

        // Sent and not billed: found by the list and counted by the dashboard, within the person's own orders.
        Assert.Equal("InProduction", await OrderStatusAsync(owner, order.Id));
        Assert.Equal([order.Id], await ToBillAsync(owner));
        Assert.Empty(await ToBillAsync(sales));

        // The draft shows what was sent, and still starts with everything that is left.
        var draft = await SendAsync<InvoiceDto>(owner, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id));
        Assert.Equal([2m, 0m, null], draft.Lines.Select(l => l.Sent)); // every row of the sent card is linked
        Assert.Equal([4m, 2m, 1m], draft.Lines.Select(l => l.Quantity));
        Assert.Equal([order.Id], await ToBillAsync(owner)); // a draft bills nothing
        draft = await SendAsync<InvoiceDto>(owner, HttpMethod.Put, $"/api/invoices/{draft.Id}",
            new SaveInvoiceRequest(draft.InvoiceDate, draft.PlaceOfSupply, [new SaveInvoiceLineRequest(counter, 2m, "4421")], draft.Version));
        var raised = await SendAsync<InvoiceDto>(owner, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
        Assert.Null(Assert.Single(raised.Lines).Sent);
        Assert.Empty(await ToBillAsync(owner)); // the rest is not sent yet

        await PackAsync(owner, b);
        Assert.Equal([order.Id], await ToBillAsync(owner)); // Ready, as before
        await DispatchAsync(owner, order.Id, b.Id);
        draft = await SendAsync<InvoiceDto>(owner, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id));
        Assert.Equal([(4m, 2m), (2m, 2m), (null, 1m)], draft.Lines.Select(l => (l.Sent, l.Quantity)));
    }

    /// <summary>Task H.2: job cards that do not say which order line they hold give "not known", never a guess; such a part-sent order is listed until its goods are billed.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task What_was_sent_is_not_known_from_typed_job_cards(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        async Task<decimal?> SentAsync(long orderId) => (await SendAsync<InvoiceDto>(owner, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(orderId))).Lines[0].Sent;

        // Nothing sent at all is known: none.
        var (typed, a, _) = await TwoJobsAsync(owner, s);
        Assert.Equal(0m, await SentAsync(typed.Id));
        await PackAsync(owner, a);
        await DispatchAsync(owner, typed.Id, a.Id);
        Assert.Null(await SentAsync(typed.Id));
        Assert.Equal([typed.Id], await ToBillAsync(owner));
        await ActAsync(owner, typed.Id, "hold"); // cannot be invoiced now
        Assert.Empty(await ToBillAsync(owner));
        await ActAsync(owner, typed.Id, "resume");
        await RaiseAsync(owner, typed.Id);
        Assert.Empty(await ToBillAsync(owner));

        // Renamed rows beside a linked one: the 2 linked pieces are out, and maybe 2 more. Not "2 sent".
        var (renamed, d, e) = await TwoJobsAsync(owner, s);
        d = await SendAsync<JobCardDto>(owner, HttpMethod.Put, $"/api/job-cards/{d.Id}", new SaveJobCardRequest(d.Title, d.TargetDate, null, [new("Counter set", null, 2, null, null, null, renamed.Lines[0].Id)], d.Version));
        e = await SendAsync<JobCardDto>(owner, HttpMethod.Put, $"/api/job-cards/{e.Id}", new SaveJobCardRequest(e.Title, e.TargetDate, null,
            [new("Counter, left side", null, 2, null, null, null), new("Counter set", null, 1, null, null, null, renamed.Lines[0].Id)], e.Version));
        await PackAsync(owner, d);
        await DispatchAsync(owner, renamed.Id, d.Id);
        Assert.Equal(2m, await SentAsync(renamed.Id)); // so far every sent row is linked
        await PackAsync(owner, e);
        await DispatchAsync(owner, renamed.Id, e.Id);
        Assert.Null(await SentAsync(renamed.Id));

        // Close with what was sent then asks the Owner: no figure filled in, and not below the 3 that surely went.
        var ask = (await owner.GetFromJsonAsync<CloseShortOptionsDto>(Uri($"/api/orders/{renamed.Id}/close-short")))!;
        Assert.Equal((null, null, 3m), (ask.Lines[0].Sent, ask.Lines[0].Suggested, ask.Lines[0].Least));
        Assert.True((await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{renamed.Id}")))!.CanCloseShort);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/orders/{renamed.Id}/close-short"),
            new CloseShortRequest("Rest dropped", [new(renamed.Lines[0].Id, 2m)], ask.Version))).StatusCode);
        await RaiseAsync(owner, renamed.Id); // out of the list below

        // More pieces on the cards than ordered: the numbers do not fit the line.
        var (order, c, _) = await TwoJobsAsync(owner, s);
        c = await SendAsync<JobCardDto>(owner, HttpMethod.Put, $"/api/job-cards/{c.Id}", new SaveJobCardRequest(c.Title, c.TargetDate, null, [new("Counter set", null, 5, null, null, null, order.Lines[0].Id)], c.Version));
        await PackAsync(owner, c);
        await DispatchAsync(owner, order.Id, c.Id);
        Assert.Null(await SentAsync(order.Id));
        Assert.Equal([order.Id], await ToBillAsync(owner));
    }

    /// <summary>Task H.2: "Waiting for advance" counts the Confirmed orders production cannot start on, with what is still due; its list shows the same orders.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Waiting_for_advance_counts_the_orders_it_opens(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        async Task<(SalesOrderDto Order, JobCardDto Job)> OrderAsync(decimal advance, long? person = null)
        {
            var (order, job, _) = await TwoJobsAsync(owner, s, person: person);
            await using var db = await databases.CreateContextAsync(provider);
            await db.SalesOrders.IgnoreQueryFilters().Where(o => o.Id == order.Id).ExecuteUpdateAsync(x => x.SetProperty(o => o.AdvanceRequired, advance));
            return (order, job);
        }

        Task PayAsync(SalesOrderDto o, decimal amount) => SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(o.Id, Today, s.Cash, null, null, amount));
        async Task ExpectAsync(HttpClient who, decimal due, params SalesOrderDto[] wanted)
        {
            var list = (await who.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders?status=WaitingAdvance")))!;
            Assert.Equal(wanted.Select(o => o.Id).OrderDescending(), list.Items.Select(o => o.Id));
            var tile = (await DashboardAsync(who)).Orders!;
            Assert.Equal((wanted.Length, due), (tile.WaitingAdvance, tile.AdvanceDue));
        }

        var (none, _) = await OrderAsync(10000m, s.Company.Salesperson.Id);
        var (part, partJob) = await OrderAsync(10000m);
        await PayAsync(part, 4000m);
        var (full, fullJob) = await OrderAsync(10000m);
        await PayAsync(full, 10000m);
        await OrderAsync(0m); // no advance asked
        await ExpectAsync(owner, 16000m, none, part);
        await ExpectAsync(sales, 10000m, none);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/orders/export?status=WaitingAdvance&columns=number"))).StatusCode);

        // The same rule as Start: refused while the order is listed, allowed when it is not.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{partJob.Id}/start"), new JobCardMoveRequest(partJob.Version, null, null))).StatusCode);
        await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{fullJob.Id}/start", new JobCardMoveRequest(fullJob.Version, null, null));

        // Money received on the order's invoice counts too; an order on hold is not waiting.
        var invoice = await RaiseAsync(owner, part.Id);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(part.CustomerId, s.Cash, 5000m, invoice.Id));
        await ExpectAsync(owner, 11000m, none, part);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(part.CustomerId, s.Cash, 1000m, invoice.Id));
        await ExpectAsync(owner, 10000m, none);
        await ActAsync(owner, none.Id, "hold");
        await ExpectAsync(owner, 0m);
    }

    /// <summary>Task G.1: a missed Installation tick is put right after production started, and the order still closes; other fields stay locked.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_missed_installation_tick_is_put_right_after_production_started(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        Task<SalesOrderDto> GetAsync(long id) => owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{id}"))!;
        static SaveSalesOrderRequest Same(SalesOrderDto o) => new(o.PromisedDate, o.InstallationRequired, o.AssignedToId, o.Notes, o.Version);
        Task<HttpResponseMessage> Put(SalesOrderDto o, SaveSalesOrderRequest r) => owner.PutAsJsonAsync(Uri($"/api/orders/{o.Id}"), r);

        var (made, a, b) = await TwoJobsAsync(owner, s);
        a = await PackAsync(owner, a);
        var order = await GetAsync(made.Id);
        Assert.Equal(("InProduction", true, false), (order.Status, order.CanEdit, order.CanEditAll));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Put(order, Same(order) with { Notes = "New note" })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Put(order, Same(order) with { AssignedToId = s.Company.Salesperson.Id })).StatusCode);
        order = await SendAsync<SalesOrderDto>(owner, HttpMethod.Put, $"/api/orders/{order.Id}", Same(order) with { PromisedDate = Today.AddDays(60) });
        Assert.Equal((Today.AddDays(60), "InProduction"), (order.PromisedDate, order.Status));

        // On hold from In production: the same two fields.
        await ActAsync(owner, order.Id, "hold");
        order = await GetAsync(order.Id);
        Assert.Equal((true, false), (order.CanEdit, order.CanEditAll));
        await ActAsync(owner, order.Id, "resume");

        // Everything is sent; only now the tick is missed.
        b = await PackAsync(owner, b);
        await DispatchAsync(owner, order.Id, a.Id);
        await DispatchAsync(owner, order.Id, b.Id);
        order = await GetAsync(order.Id);
        Assert.Equal("Dispatched", order.Status);
        order = await SendAsync<SalesOrderDto>(owner, HttpMethod.Put, $"/api/orders/{order.Id}", Same(order) with { InstallationRequired = true });
        var visit = await SendAsync<InstallationDto>(owner, HttpMethod.Post, "/api/installations", new SaveInstallationRequest(order.Id, Today, "Murugan", null, null));
        order = await GetAsync(order.Id);
        Assert.Equal((visit.Id, false), (order.Progress.InstallationId, order.Progress.InstallationDone));
        using (var refused = await Put(order, Same(order) with { InstallationRequired = false }))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, refused.StatusCode);
            Assert.Contains("already has an installation", await refused.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        await UploadAsync(owner, visit.Id);
        await SendAsync<InstallationDto>(owner, HttpMethod.Post, $"/api/installations/{visit.Id}/done", new InstallationDoneRequest(Today, "Murugan", "Mr Ravi", null, visit.Version));
        var invoice = await RaiseAsync(owner, order.Id);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(order.CustomerId, s.Cash, invoice.Balance, invoice.Id));
        order = await GetAsync(order.Id);
        Assert.Equal(("Closed", false), (order.Status, order.CanEdit));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Put(order, Same(order) with { PromisedDate = Today.AddDays(90) })).StatusCode);

        // Ticked by mistake, sent and paid: unticking closes the order at once.
        var (wrong, c, d) = await TwoJobsAsync(owner, s, installation: true);
        foreach (var card in new[] { c, d })
        {
            await PackAsync(owner, card);
            await DispatchAsync(owner, wrong.Id, card.Id);
        }

        invoice = await RaiseAsync(owner, wrong.Id);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments", Pay(wrong.CustomerId, s.Cash, invoice.Balance, invoice.Id));
        order = await GetAsync(wrong.Id);
        Assert.Equal("Dispatched", order.Status);
        order = await SendAsync<SalesOrderDto>(owner, HttpMethod.Put, $"/api/orders/{wrong.Id}", Same(order) with { InstallationRequired = false });
        Assert.Equal("Closed", order.Status);
    }

    /// <summary>
    /// Task G.5: the Fitted box on a dispatched order (visit, photo, done), with no Delivered. Stopped after the photo it leaves a
    /// planned visit that can be finished; someone who may only look reads who it waits for.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_dispatched_order_is_fitted_from_one_box_and_can_be_finished_later(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        var (order, a, b) = await TwoJobsAsync(owner, s, installation: true);
        foreach (var card in new[] { a, b })
        {
            await PackAsync(owner, card);
            await DispatchAsync(owner, order.Id, card.Id);
        }

        // Signed by starts with the site's own contact, else the customer's main one.
        async Task<string?> SiteContactAsync() => (await owner.GetFromJsonAsync<DispatchOptionsDto>(Uri($"/api/challans/order/{order.Id}")))!.SiteContactName;
        Assert.Equal("Mr Ravi Kumar", await SiteContactAsync());
        await using (var db = await databases.CreateContextAsync(provider))
        {
            var showroom = await db.CustomerShowrooms.IgnoreQueryFilters().Where(x => x.CustomerId == order.CustomerId).Select(x => x.Id).SingleAsync();
            await db.CustomerShowrooms.IgnoreQueryFilters().Where(x => x.Id == showroom).ExecuteUpdateAsync(x => x.SetProperty(r => r.ContactName, "Ms Latha"));
            await db.SalesOrders.IgnoreQueryFilters().Where(o => o.Id == order.Id).ExecuteUpdateAsync(x => x.SetProperty(o => o.ShowroomId, showroom));
        }

        Assert.Equal("Ms Latha", await SiteContactAsync());

        // Stopped after the photo.
        var visit = await SendAsync<InstallationDto>(owner, HttpMethod.Post, "/api/installations", new SaveInstallationRequest(order.Id, Today, null, null, null));
        await UploadAsync(owner, visit.Id);
        order = (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{order.Id}")))!;
        Assert.Equal(("Dispatched", visit.Id, false), (order.Status, order.Progress.InstallationId, order.Progress.InstallationDone));
        var photos = (await owner.GetFromJsonAsync<AttachmentListDto>(Uri($"/api/records/installation/{visit.Id}/attachments")))!;
        Assert.Single(photos.Items);
        Assert.Equal((true, null), (visit.CanMarkDone, visit.WaitingFor));
        var seen = (await accounts.GetFromJsonAsync<InstallationDto>(Uri($"/api/installations/{visit.Id}")))!;
        Assert.False(seen.CanMarkDone);
        Assert.Equal("the Owner", seen.WaitingFor);

        // Finished later, with the version the visit was made with: a photo does not change it.
        visit = await SendAsync<InstallationDto>(owner, HttpMethod.Post, $"/api/installations/{visit.Id}/done", new InstallationDoneRequest(Today, "Murugan", "Ms Latha", null, visit.Version));
        Assert.Equal("Done", visit.Status);
        Assert.Equal("Installed", await OrderStatusAsync(owner, order.Id));
        Assert.Null((await accounts.GetFromJsonAsync<InstallationDto>(Uri($"/api/installations/{visit.Id}")))!.WaitingFor);
    }

    /// <summary>Task G.6: a job moved back while its challan is Ready: the challan names it and cannot go until it is packed again.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_ready_challan_names_the_job_that_is_no_longer_packed(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var (order, a, _) = await TwoJobsAsync(owner, s);
        a = await PackAsync(owner, a);
        var challan = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, null, a.Id));
        Assert.Equal((true, null), (challan.CanDispatch, challan.UnpackedJob));

        a = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{a.Id}/move-back", new JobCardMoveRequest(a.Version, "Scratched", 1));
        challan = (await owner.GetFromJsonAsync<ChallanDto>(Uri($"/api/challans/{challan.Id}")))!;
        Assert.Equal((true, false, a.Number), (challan.CanEdit, challan.CanDispatch, challan.UnpackedJob));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/challans/{challan.Id}/dispatch"), new ChallanActionRequest(challan.Version))).StatusCode);

        await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{a.Id}/finish-stage", new JobCardMoveRequest(a.Version, null, null));
        challan = (await owner.GetFromJsonAsync<ChallanDto>(Uri($"/api/challans/{challan.Id}")))!;
        Assert.Equal((true, null), (challan.CanDispatch, challan.UnpackedJob));
        challan = await SendAsync<ChallanDto>(owner, HttpMethod.Post, $"/api/challans/{challan.Id}/dispatch", new ChallanActionRequest(challan.Version));
        Assert.Equal((false, null), (challan.CanDispatch, challan.UnpackedJob)); // Done now, not "no longer packed"
    }

    /// <summary>Task G.1: unticking and planning the visit at the same moment: exactly one of them, never a visit on an order without installation.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Unticking_and_planning_the_installation_at_once_one_wins(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var (made, a, _) = await TwoJobsAsync(owner, s, installation: true);
        a = await PackAsync(owner, a);
        await DispatchAsync(owner, made.Id, a.Id);
        var order = (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{made.Id}")))!;
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.UnprocessableEntity], await databases.AtOnceAsync(provider,
            db => db.SalesOrders.IgnoreQueryFilters().Where(o => o.Id == order.Id).ExecuteUpdateAsync(x => x.SetProperty(o => o.Version, o => o.Version)),
            () => owner.PutAsJsonAsync(Uri($"/api/orders/{order.Id}"), new SaveSalesOrderRequest(order.PromisedDate, false, order.AssignedToId, order.Notes, order.Version)),
            () => owner.PostAsJsonAsync(Uri("/api/installations"), new SaveInstallationRequest(order.Id, Today, null, null, null))));
    }

    /// <summary>Task G.1: two taps on Make invoice give one draft; after it is raised in part, the next tap makes the next one.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Make_invoice_opens_the_draft_there_is(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        var (order, _, _) = await TwoJobsAsync(owner, s);

        var taps = await Task.WhenAll(new[] { owner, accounts, owner, accounts }.Select(who => SendAsync<InvoiceDto>(who, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id))));
        var draft = taps[0];
        Assert.All(taps, t => Assert.Equal(draft.Id, t.Id));
        Assert.Equal(1, (await owner.GetFromJsonAsync<PagedResult<InvoiceListItemDto>>(Uri($"/api/invoices?orderId={order.Id}")))!.Total);

        // The draft keeps what was typed in it.
        draft = await SendAsync<InvoiceDto>(accounts, HttpMethod.Put, $"/api/invoices/{draft.Id}",
            new SaveInvoiceRequest(draft.InvoiceDate, draft.PlaceOfSupply, [new SaveInvoiceLineRequest(draft.Lines[0].SalesOrderLineId, 1m, "4421")], draft.Version));
        var again = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id));
        Assert.Equal((draft.Id, draft.Balance), (again.Id, again.Balance));

        await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
        var next = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id));
        Assert.NotEqual(draft.Id, next.Id);
    }

    /// <summary>Task G.1: what the next-step line of the order is worked out from, and whose name stands after "Waiting for".</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_order_says_how_far_it_is_and_who_may_do_the_next_step(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        async Task<SalesOrderProgressDto> ProgressAsync(long id) => (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{id}")))!.Progress;

        var doers = (await sales.GetFromJsonAsync<SalesOrderOptionsDto>(Uri("/api/orders/options")))!.Doers;
        Assert.Equal(("Accounts", "Accounts", "the Owner", "the Owner", "Salesperson"), (doers["receive"], doers["invoice"], doers["job"], doers["challan"], doers["resume"]));

        // Nobody active in Accounts: the Owner does it. Dispatch cannot be switched off (task G.7): an old "off" row changes nothing.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Users.IgnoreQueryFilters().Where(u => u.Id == s.Company.Accounts.Id || u.Id == s.Company.SalesAndAccounts.Id).ExecuteUpdateAsync(x => x.SetProperty(u => u.IsActive, false));
            db.ModuleSwitches.Add(new Mostrar.Domain.Platform.ModuleSwitch(s.Company.CompanyId, "dispatch", false));
            await db.SaveChangesAsync();
        }

        doers = (await sales.GetFromJsonAsync<SalesOrderOptionsDto>(Uri("/api/orders/options")))!.Doers;
        Assert.Equal("the Owner", doers["receive"]);
        Assert.Equal("the Owner", doers["challan"]);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.ModuleSwitches.IgnoreQueryFilters().Where(m => m.CompanyId == s.Company.CompanyId).ExecuteDeleteAsync();
        }

        var (order, a, b) = await TwoJobsAsync(owner, s);
        Assert.Equal(new SalesOrderProgressDto(2, 2, null, null, null, false, true, 0m), await ProgressAsync(order.Id));
        a = await PackAsync(owner, a);
        Assert.Equal(new SalesOrderProgressDto(2, 1, b.Id, null, null, false, true, 0m), await ProgressAsync(order.Id));
        var challan = await SendAsync<ChallanDto>(owner, HttpMethod.Post, "/api/challans", Challan(order.Id, null, a.Id));
        Assert.Equal(challan.Id, (await ProgressAsync(order.Id)).ChallanId);
        await SendAsync<ChallanDto>(owner, HttpMethod.Post, $"/api/challans/{challan.Id}/dispatch", new ChallanActionRequest(challan.Version));
        await RaiseAsync(owner, order.Id);
        Assert.Equal(new SalesOrderProgressDto(2, 1, b.Id, null, null, false, false, 0m), await ProgressAsync(order.Id));

        // Cancelled with money to give back, until it is marked refunded.
        var (gone, _, _) = await TwoJobsAsync(owner, s);
        var receipt = await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(gone.Id, Today, s.Cash, null, null, 5000m));
        gone = (await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{gone.Id}")))!;
        gone = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{gone.Id}/cancel", new SalesOrderActionRequest("Customer walked away", gone.Version, "Refund"));
        Assert.Equal(5000m, gone.Progress.RefundDue);
        receipt = (await owner.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{receipt.Id}")))!;
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, $"/api/receipts/{receipt.Id}/refunded", new MarkRefundedRequest(Today, s.Cash, null, receipt.Version));
        Assert.Equal(0m, (await ProgressAsync(gone.Id)).RefundDue);
    }

    // ---- helpers ----

    /// <summary>The orders under Not yet invoiced; the dashboard must count the same ones.</summary>
    private static async Task<IEnumerable<long>> ToBillAsync(HttpClient client)
    {
        var list = (await client.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders?status=ToBill")))!;
        Assert.Equal(list.Total, (await DashboardAsync(client)).Orders!.NotInvoiced);
        return list.Items.Select(o => o.Id);
    }

    private static async Task<(SalesOrderDto Order, JobCardDto A, JobCardDto B)> TwoJobsAsync(HttpClient client, Setup s, bool installation = false, long? person = null)
    {
        var customer = await SendAsync<CustomerDto>(client, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest("Gold House " + Random.Shared.Next(100000, 999999), null, null, "Cross Cut Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
            new SaveContactRequest("Mr Ravi Kumar", "Proprietor", "98" + Random.Shared.Next(10000000, 99999999), null, true, null),
            new SaveShowroomRequest("Main showroom", "Cross Cut Road", null, "Coimbatore", null, "33", null, null, null)));
        var q = await SendAsync<QuotationDto>(client, HttpMethod.Post, "/api/quotations", new SaveQuotationRequest(customer.Id, null, null, Today.AddDays(15), "33", person, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 4, s.Nos, 10000m, 0m, s.Gst, s.Hsn)], [], null));
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
        var order = await SendAsync<SalesOrderDto>(client, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), installation, null, q.Version));
        Task<JobCardDto> Card(string title) => SendAsync<JobCardDto>(client, HttpMethod.Post, "/api/job-cards", new CreateJobCardRequest(order.Id, title, Today.AddDays(10), null, [new("Base", null, 1, null, null, null)]));
        return (order, await Card("Counter 1"), await Card("Counter 2"));
    }

    private static async Task ActAsync(HttpClient client, long orderId, string action)
    {
        var order = (await client.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{orderId}")))!;
        await SendAsync<SalesOrderDto>(client, HttpMethod.Post, $"/api/orders/{orderId}/{action}", new SalesOrderActionRequest(null, order.Version));
    }

    private static async Task DispatchAsync(HttpClient client, long orderId, long jobId)
    {
        var challan = await SendAsync<ChallanDto>(client, HttpMethod.Post, "/api/challans", Challan(orderId, null, jobId));
        await SendAsync<ChallanDto>(client, HttpMethod.Post, $"/api/challans/{challan.Id}/dispatch", new ChallanActionRequest(challan.Version));
    }

    private static async Task<InvoiceDto> RaiseAsync(HttpClient client, long orderId)
    {
        var draft = await SendAsync<InvoiceDto>(client, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(orderId));
        return await SendAsync<InvoiceDto>(client, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
    }

    private sealed record Setup(TestCompany Company, long Nos, long Gst, long Hsn, long Cash);

    private static SaveChallanRequest Challan(long orderId, long? showroomId, long jobId) =>
        new(orderId, Today, showroomId, [jobId], ["Counter top, wrapped", "Base and plinth"], "Sri Murugan Transport", "TN 38 AB 1234", "LR-552", "98430 12345", null);

    private static ReceivePaymentRequest Pay(long customerId, long mode, decimal amount, long invoiceId) =>
        new(customerId, Today, mode, null, null, amount, [new PaymentAllocationRequest(invoiceId, amount)]);

    private static async Task<JobCardDto> PackAsync(HttpClient client, JobCardDto card, bool last = true)
    {
        card = await SendAsync<JobCardDto>(client, HttpMethod.Post, $"/api/job-cards/{card.Id}/start", new JobCardMoveRequest(card.Version, null, null));
        card = await SendAsync<JobCardDto>(client, HttpMethod.Post, $"/api/job-cards/{card.Id}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        if (!last)
        {
            return card;
        }

        card = await SendAsync<JobCardDto>(client, HttpMethod.Post, $"/api/job-cards/{card.Id}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal(nameof(JobCardStatus.Packed), card.Status);
        return card;
    }

    private static async Task<string> OrderStatusAsync(HttpClient client, long orderId) =>
        (await client.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{orderId}")))!.Status;

    private static async Task<DashboardDto> DashboardAsync(HttpClient client) => (await client.GetFromJsonAsync<DashboardDto>(Uri("/api/dashboard")))!;

    private static async Task UploadAsync(HttpClient client, long installationId)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(PngHead);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "file", "after.png");
        using var response = await client.PostAsync(Uri($"/api/records/installation/{installationId}/attachments"), form);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object body)
    {
        using var message = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body, body.GetType()) };
        using var response = await client.SendAsync(message);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private async Task<Setup> SetUpAsync(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider);
        MasterSeeder.AddStartingItems(db, company.CompanyId);
        var rate = new TaxRate(company.CompanyId, 18m, 1, true);
        db.TaxRates.Add(rate);
        var hsn = new HsnCode(company.CompanyId, "4421", "Wooden displays", null);
        db.HsnCodes.Add(hsn);
        db.ProductionStages.Add(new ProductionStage(company.CompanyId, "Cutting", 1, 2m));
        db.ProductionStages.Add(new ProductionStage(company.CompanyId, "Packing", 2, 1m));
        await db.SaveChangesAsync();
        var items = db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId);
        var nos = await items.Where(m => m.List == MasterList.Unit && m.Name == "Nos").Select(m => m.Id).SingleAsync();
        var cash = await items.Where(m => m.List == MasterList.PaymentMode && m.Name == "Cash").Select(m => m.Id).SingleAsync();
        return new Setup(company, nos, rate.Id, hsn.Id, cash);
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
