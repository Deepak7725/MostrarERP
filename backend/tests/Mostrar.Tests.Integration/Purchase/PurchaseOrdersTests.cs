using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Auth;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Purchase;

/// <summary>
/// Task 3.2 "Done when": a purchase order above the person's limit waits for approval and the PDF prints. Also: GST type from the
/// supplier's state, a Draft-only edit, return / send / cancel, and rights. Runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class PurchaseOrdersTests(DatabasesFixture databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Orders_above_the_limit_wait_for_approval_and_the_pdf_prints(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long board, nos, rate;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var gst = new TaxRate(company.CompanyId, 18m, 1, true);
            db.TaxRates.Add(gst);
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            board = items.Single(m => m.List == MasterList.MaterialCategory && m.Name == "Board").Id;
            nos = items.Single(m => m.List == MasterList.Unit && m.Name == "Nos").Id;
            rate = gst.Id;
        }

        // The Accounts role may now raise purchase orders up to ₹1,000 (the Owner has no limit).
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(company.Owner.Id, company.CompanyId)))
        {
            var role = await db.Roles.SingleAsync(r => r.Name == Role.Accounts);
            role.SetLimits(true, 0m, 1000m);
            var row = await db.RolePermissions.SingleAsync(p => p.RoleId == role.Id && p.ScreenKey == Permissions.PurchaseOrders);
            row.Change(PermissionActions.View | PermissionActions.Create | PermissionActions.Edit | PermissionActions.Approve | PermissionActions.Print, DataScope.All);
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var accounts = await SignInAsync(api, company.Accounts);
        using var sales = await SignInAsync(api, company.Salesperson);

        var mdf = (await PostAsync<MaterialDto>(owner, "/api/materials",
            new SaveMaterialRequest("MDF-18", "MDF board 18 mm", board, nos, null, null, null, null, true, null, null, null, null)));

        // Suppliers: duplicate name and a bad mobile are refused; Accounts reads but does not add.
        var tn = await PostAsync<SupplierDto>(owner, "/api/suppliers", Supplier("Sri Board Traders", "33"));
        var kerala = await PostAsync<SupplierDto>(owner, "/api/suppliers", Supplier("Kochi Boards", "32"));
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/suppliers"), Supplier("sri board traders", "33")), "name");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/suppliers"), Supplier("Other", "33") with { Mobile = "123" }), "mobile");
        Assert.Equal(2, (await accounts.GetFromJsonAsync<PagedResult<SupplierListItemDto>>(Uri("/api/suppliers")))!.Total);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri("/api/suppliers"), Supplier("X", "33"))).StatusCode);

        // GST type follows the supplier's state: Tamil Nadu (ours) = CGST + SGST, Kerala = IGST.
        var local = await PostAsync<PurchaseOrderDto>(owner, "/api/purchase-orders", Order(tn.Id, Line(mdf.Id, 10m, 100m, rate)));
        Assert.Equal("PO/0001", local.Number);
        Assert.Equal(("Draft", 1000m, 90m, 90m, 0m, 1180m), (local.Status, local.Totals.Taxable, local.Totals.Cgst, local.Totals.Sgst, local.Totals.Igst, local.Totals.GrandTotal));
        var inter = await PostAsync<PurchaseOrderDto>(owner, "/api/purchase-orders", Order(kerala.Id, Line(mdf.Id, 10m, 100m, rate)));
        Assert.Equal((0m, 0m, 180m, true), (inter.Totals.Cgst, inter.Totals.Sgst, inter.Totals.Igst, inter.Totals.IsInterState));

        // A Draft is edited (the totals follow); no lines or a missing rate are refused.
        var edited = await SendAsync<PurchaseOrderDto>(owner, HttpMethod.Put, $"/api/purchase-orders/{local.Id}", Order(tn.Id, Line(mdf.Id, 20m, 100m, rate)) with { Version = local.Version });
        Assert.Equal(2360m, edited.Totals.GrandTotal);
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/purchase-orders"), Order(tn.Id) with { Lines = [] }), "lines");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/purchase-orders"), Order(tn.Id, Line(mdf.Id, 1m, 1m, rate) with { TaxRateId = null })), "lines[0].taxRateId");

        // Task F.46: another material at the same quantity and rate leaves the totals alone; the other phone's old page is still refused.
        var ply = await PostAsync<MaterialDto>(owner, "/api/materials",
            new SaveMaterialRequest("PLY-18", "Plywood 18 mm", board, nos, null, null, null, null, true, null, null, null, null));
        await SendAsync<PurchaseOrderDto>(owner, HttpMethod.Put, $"/api/purchase-orders/{local.Id}", Order(tn.Id, Line(ply.Id, 20m, 100m, rate)) with { Version = edited.Version });
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(Uri($"/api/purchase-orders/{local.Id}"),
            Order(tn.Id, Line(mdf.Id, 20m, 100m, rate)) with { Version = edited.Version })).StatusCode);

        // The Owner has no limit: Submit approves at once; an Approved order cannot be edited.
        var approved = await ActAsync(owner, local.Id, "submit");
        Assert.Equal(("Approved", false), (approved.Status, approved.CanEdit));
        using (var refused = await owner.PutAsJsonAsync(Uri($"/api/purchase-orders/{local.Id}"), Order(tn.Id, Line(mdf.Id, 1m, 1m, rate)) with { Version = approved.Version }))
        {
            Assert.True(refused.StatusCode == HttpStatusCode.UnprocessableEntity, await refused.Content.ReadAsStringAsync());
        }

        // Accounts' limit is ₹1,000: a ₹1,180 order waits, and Accounts cannot approve it; the Owner does.
        var big = await PostAsync<PurchaseOrderDto>(accounts, "/api/purchase-orders", Order(tn.Id, Line(mdf.Id, 10m, 100m, rate)));
        Assert.True(big.WillWaitForApproval);
        var waiting = await ActAsync(accounts, big.Id, "submit");
        Assert.Equal(("PendingApproval", false, false), (waiting.Status, waiting.CanApprove, waiting.CanEdit));
        using (var tooBig = await accounts.PostAsJsonAsync(Uri($"/api/purchase-orders/{big.Id}/approve"), new PurchaseOrderActionRequest(null, waiting.Version)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, tooBig.StatusCode);
        }

        Assert.Equal("PendingApproval", (await owner.GetFromJsonAsync<PurchaseOrderDto>(Uri($"/api/purchase-orders/{big.Id}")))!.Status);
        Assert.True((await owner.GetFromJsonAsync<PurchaseOrderDto>(Uri($"/api/purchase-orders/{big.Id}")))!.CanApprove);
        var approvedByOwner = await ActAsync(owner, big.Id, "approve");
        Assert.Equal(("Approved", company.Owner.FullName), (approvedByOwner.Status, approvedByOwner.ApprovedBy));

        // A small order (₹590) is within Accounts' limit and is approved at once.
        var small = await PostAsync<PurchaseOrderDto>(accounts, "/api/purchase-orders", Order(tn.Id, Line(mdf.Id, 5m, 100m, rate)));
        Assert.Equal("Approved", (await ActAsync(accounts, small.Id, "submit")).Status);

        // Returning needs a reason and brings the order back to Draft.
        var again = await PostAsync<PurchaseOrderDto>(accounts, "/api/purchase-orders", Order(kerala.Id, Line(mdf.Id, 10m, 100m, rate)));
        await ActAsync(accounts, again.Id, "submit");
        await ExpectFieldErrorAsync(RawActAsync(owner, again.Id, "return"), "reason");
        var returned = await ActAsync(owner, again.Id, "return", "Check the rate");
        Assert.Equal(("Draft", "Check the rate"), (returned.Status, returned.ReturnedReason));

        // PDF and Send box (see cost is needed), then Sent; cancel needs a reason; only a Draft is deleted.
        using (var pdf = await owner.GetAsync(Uri($"/api/purchase-orders/{local.Id}/pdf")))
        {
            Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
            Assert.Equal("application/pdf", pdf.Content.Headers.ContentType?.MediaType);
            Assert.StartsWith("%PDF", System.Text.Encoding.ASCII.GetString((await pdf.Content.ReadAsByteArrayAsync())[..4]), StringComparison.Ordinal);
        }

        var share = (await owner.GetFromJsonAsync<PurchaseOrderShareDto>(Uri($"/api/purchase-orders/{local.Id}/share")))!;
        Assert.Contains("PO/0001", share.WhatsAppText, StringComparison.Ordinal);
        Assert.Equal("Sent", (await ActAsync(owner, local.Id, "sent")).Status);
        await ExpectFieldErrorAsync(RawActAsync(owner, local.Id, "cancel"), "reason");
        Assert.Equal("Cancelled", (await ActAsync(owner, local.Id, "cancel", "Wrong supplier")).Status);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/purchase-orders/{local.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/purchase-orders/{again.Id}"))).StatusCode);

        // List, filter, export, and the Salesperson has no access.
        var list = (await owner.GetFromJsonAsync<PagedResult<PurchaseOrderListItemDto>>(Uri("/api/purchase-orders?status=Approved")))!;
        Assert.Equal(2, list.Total); // big and small (the Kerala draft was never submitted)
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/purchase-orders/export"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/purchase-orders"))).StatusCode);
    }

    private static SaveSupplierRequest Supplier(string name, string state) =>
        new(name, null, null, null, null, null, null, null, null, state, 30, null, true, null);

    private static SavePurchaseOrderLineRequest Line(long material, decimal quantity, decimal rate, long taxRate) => new(material, quantity, rate, taxRate);

    private static SavePurchaseOrderRequest Order(long supplier, params SavePurchaseOrderLineRequest[] lines) => new(supplier, null, null, null, lines, null);

    private static async Task<PurchaseOrderDto> ActAsync(HttpClient client, long id, string action, string? reason = null)
    {
        var current = (await client.GetFromJsonAsync<PurchaseOrderDto>(Uri($"/api/purchase-orders/{id}")))!;
        return await PostAsync<PurchaseOrderDto>(client, $"/api/purchase-orders/{id}/{action}", new PurchaseOrderActionRequest(reason, current.Version));
    }

    private static async Task<HttpResponseMessage> RawActAsync(HttpClient client, long id, string action)
    {
        var current = (await client.GetFromJsonAsync<PurchaseOrderDto>(Uri($"/api/purchase-orders/{id}")))!;
        return await client.PostAsJsonAsync(Uri($"/api/purchase-orders/{id}/{action}"), new PurchaseOrderActionRequest(null, current.Version));
    }

    private static Task<T> PostAsync<T>(HttpClient client, string path, object body) => SendAsync<T>(client, HttpMethod.Post, path, body);

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object body)
    {
        using var request = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body, body.GetType()) };
        using var response = await client.SendAsync(request);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private static async Task ExpectFieldErrorAsync(Task<HttpResponseMessage> call, string field)
    {
        using var response = await call;
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.BadRequest, body);
        Assert.Contains(field, (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys, StringComparer.OrdinalIgnoreCase);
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
