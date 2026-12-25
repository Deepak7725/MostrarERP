using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Domain.Identity;
using Mostrar.Application;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Purchase;

/// <summary>
/// Task 3.3 "Done when": a partial goods receipt sets the purchase order to Part received and stock goes up by the accepted
/// quantity only. Also: the open-balance limit, Draft-only edit, direct receipts, last rate and average cost, Close, and rights.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class GoodsReceiptsTests(DatabasesFixture databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_partial_receipt_sets_part_received_and_stock_rises_by_the_accepted_quantity(DatabaseProvider provider)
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

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);

        var mdf = await PostAsync<MaterialDto>(owner, "/api/materials",
            new SaveMaterialRequest("MDF-18", "MDF board 18 mm", board, nos, null, null, null, null, true, null, null, null, null));
        var tn = await PostAsync<SupplierDto>(owner, "/api/suppliers", new SaveSupplierRequest("Sri Board Traders", null, null, null, null, null, null, null, null, "33", 30, null, true, null));
        var po = await PostAsync<PurchaseOrderDto>(owner, "/api/purchase-orders", new SavePurchaseOrderRequest(tn.Id, null, null, null, [new(mdf.Id, 10m, 100m, rate)], null));

        // Task G.6: the material says which order brings it; someone who may not see orders only learns that it is coming.
        async Task<(string?, long?, string?)> ComingAsync(HttpClient who) =>
            (await who.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}"))) is { } m ? (m.OpenOrderStatus, m.OpenOrderId, m.OpenOrderNumber) : default;
        Assert.Equal(("Draft", po.Id, po.Number), await ComingAsync(owner));
        await using (var db = await databases.CreateContextAsync(provider))
        {
            var role = await db.Roles.IgnoreQueryFilters().Where(r => r.CompanyId == company.CompanyId && r.Name == Role.Salesperson).Select(r => r.Id).SingleAsync();
            db.RolePermissions.Add(new RolePermission(company.CompanyId, role, Permissions.Materials, PermissionActions.View, DataScope.All));
            await db.SaveChangesAsync();
        }

        Assert.Equal(("Draft", null, null), await ComingAsync(sales));

        // A Draft order cannot receive goods; once Approved it can.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.GetAsync(Uri($"/api/goods-receipts/order/{po.Id}"))).StatusCode);
        po = await ActAsync(owner, po.Id, "submit");
        Assert.Equal(("Approved", true), (po.Status, po.CanReceive));
        // An order that is further on is named before a newer Draft.
        var newer = await PostAsync<PurchaseOrderDto>(owner, "/api/purchase-orders", new SavePurchaseOrderRequest(tn.Id, null, null, null, [new(mdf.Id, 1m, 100m, rate)], null));
        Assert.Equal(("Approved", po.Id, po.Number), await ComingAsync(owner));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/purchase-orders/{newer.Id}"))).StatusCode);
        var poLine = (await owner.GetFromJsonAsync<GoodsReceiptOrderDto>(Uri($"/api/goods-receipts/order/{po.Id}")))!.Lines.Single();
        Assert.Equal((10m, 0m, 10m), (poLine.Ordered, poLine.AcceptedBefore, poLine.Balance));

        // Receive 6, accept 5 (1 rejected). Nothing moves until it is posted.
        var first = await PostAsync<GoodsReceiptDto>(owner, "/api/goods-receipts",
            new SaveGoodsReceiptRequest(null, tn.Id, po.Id, "INV-77", null, null, [new(mdf.Id, poLine.PurchaseOrderLineId, 6m, 5m, 100m, "1 cracked")], null));
        Assert.Equal(("GRN/0001", "Draft", 1m), (first.Number, first.Status, first.Lines.Single().RejectedQuantity));
        Assert.Equal(0m, (await owner.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}")))!.StockOnHand);

        // Over the open balance, a line outside the order and accepted above received are refused.
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/goods-receipts"),
            new SaveGoodsReceiptRequest(null, tn.Id, po.Id, null, null, null, [new(mdf.Id, poLine.PurchaseOrderLineId, 11m, 11m, 100m, null)], null)), "lines[0].acceptedQuantity");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/goods-receipts"),
            new SaveGoodsReceiptRequest(null, tn.Id, po.Id, null, null, null, [new(mdf.Id, null, 1m, 1m, 100m, null)], null)), "lines[0].purchaseOrderLineId");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/goods-receipts"),
            new SaveGoodsReceiptRequest(null, tn.Id, po.Id, null, null, null, [new(mdf.Id, poLine.PurchaseOrderLineId, 5m, 6m, 100m, null)], null)), "lines[0].acceptedQuantity");

        // A Draft is edited, then posted: stock +5 (not 6), last rate and average cost follow, the order is Part received.
        var edited = await SendAsync<GoodsReceiptDto>(owner, HttpMethod.Put, $"/api/goods-receipts/{first.Id}",
            new SaveGoodsReceiptRequest(null, tn.Id, po.Id, "INV-77", null, null, [new(mdf.Id, poLine.PurchaseOrderLineId, 6m, 5m, 110m, "1 cracked")], first.Version));
        // Task F.46: another phone still shows the receipt before that edit; it cannot post what it never saw.
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Uri($"/api/goods-receipts/{first.Id}/post"), new GoodsReceiptActionRequest(first.Version))).StatusCode);
        Assert.Equal(0m, (await owner.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}")))!.StockOnHand);
        var posted = await PostAsync<GoodsReceiptDto>(owner, $"/api/goods-receipts/{first.Id}/post", new GoodsReceiptActionRequest(edited.Version));
        Assert.Equal(("Posted", false), (posted.Status, posted.CanEdit));
        var material = (await owner.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}")))!;
        Assert.Equal((5m, 110m, 110m), (material.StockOnHand, material.LastPurchaseRate, material.AverageCost));
        Assert.Equal(po.Id, material.OpenOrderId); // 5 still to come
        Assert.Equal("PartReceived", (await owner.GetFromJsonAsync<PurchaseOrderDto>(Uri($"/api/purchase-orders/{po.Id}")))!.Status);

        // A posted receipt is never edited or deleted.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PutAsJsonAsync(Uri($"/api/goods-receipts/{first.Id}"),
            new SaveGoodsReceiptRequest(null, tn.Id, po.Id, null, null, null, [new(mdf.Id, poLine.PurchaseOrderLineId, 6m, 5m, 110m, null)], posted.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/goods-receipts/{first.Id}"))).StatusCode);

        // Only 5 is still open; the second receipt takes it and the order becomes Received, then Closed.
        var rest = (await owner.GetFromJsonAsync<GoodsReceiptOrderDto>(Uri($"/api/goods-receipts/order/{po.Id}")))!.Lines.Single();
        Assert.Equal(5m, rest.Balance);
        var second = await PostAsync<GoodsReceiptDto>(owner, "/api/goods-receipts",
            new SaveGoodsReceiptRequest(null, tn.Id, po.Id, null, null, null, [new(mdf.Id, rest.PurchaseOrderLineId, 5m, 5m, 100m, null)], null));
        var late = await PostAsync<GoodsReceiptDto>(owner, "/api/goods-receipts",
            new SaveGoodsReceiptRequest(null, tn.Id, po.Id, null, null, null, [new(mdf.Id, rest.PurchaseOrderLineId, 5m, 5m, 100m, null)], null));
        Assert.Equal((false, true, true), (late.OrderClosed, late.CanEdit, late.CanPost));
        await PostAsync<GoodsReceiptDto>(owner, $"/api/goods-receipts/{second.Id}/post", new GoodsReceiptActionRequest(second.Version));

        // Task G.6: the other receipt took the last of the order; this Draft can only be deleted.
        late = (await owner.GetFromJsonAsync<GoodsReceiptDto>(Uri($"/api/goods-receipts/{late.Id}")))!;
        Assert.Equal((true, false, false, true), (late.OrderClosed, late.CanEdit, late.CanPost, late.CanDelete));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/goods-receipts/{late.Id}"))).StatusCode);
        material = (await owner.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}")))!;
        Assert.Equal((10m, 100m, 105m), (material.StockOnHand, material.LastPurchaseRate, material.AverageCost)); // (5×110 + 5×100) ÷ 10
        po = (await owner.GetFromJsonAsync<PurchaseOrderDto>(Uri($"/api/purchase-orders/{po.Id}")))!;
        Assert.Equal(("Received", true), (po.Status, po.CanClose));
        Assert.Equal((null, null, null), await ComingAsync(owner));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.GetAsync(Uri($"/api/goods-receipts/order/{po.Id}"))).StatusCode);
        Assert.Equal("Closed", (await ActAsync(owner, po.Id, "close")).Status);

        // A direct receipt (no order) types its lines; a Draft can be deleted.
        var direct = await PostAsync<GoodsReceiptDto>(owner, "/api/goods-receipts",
            new SaveGoodsReceiptRequest(null, tn.Id, null, null, null, null, [new(mdf.Id, null, 4m, 4m, 100m, null)], null));
        await PostAsync<GoodsReceiptDto>(owner, $"/api/goods-receipts/{direct.Id}/post", new GoodsReceiptActionRequest(direct.Version));
        Assert.Equal(14m, (await owner.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}")))!.StockOnHand);
        var scrap = await PostAsync<GoodsReceiptDto>(owner, "/api/goods-receipts",
            new SaveGoodsReceiptRequest(null, tn.Id, null, null, null, null, [new(mdf.Id, null, 1m, 1m, 100m, null)], null));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/goods-receipts/{scrap.Id}"))).StatusCode);

        // List, filter, export, and the Salesperson has no access.
        Assert.Equal(3, (await owner.GetFromJsonAsync<PagedResult<GoodsReceiptListItemDto>>(Uri("/api/goods-receipts?status=Posted")))!.Total);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/goods-receipts/export"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/goods-receipts"))).StatusCode);
    }

    /// <summary>
    /// Task H.1: receipts of one order posted at the same moment take turns: two that fit are both posted, never more than ordered,
    /// and none is posted on an order closed at that moment.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Receipts_posted_at_once_take_turns_and_never_pass_the_order(DatabaseProvider provider)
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

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        var mdf = await PostAsync<MaterialDto>(owner, "/api/materials", new SaveMaterialRequest("MDF-18", "MDF board 18 mm", board, nos, null, null, null, null, true, null, null, null, null));
        var supplier = await PostAsync<SupplierDto>(owner, "/api/suppliers", new SaveSupplierRequest("Sri Board Traders", null, null, null, null, null, null, null, null, "33", 30, null, true, null));
        var po = await PostAsync<PurchaseOrderDto>(owner, "/api/purchase-orders", new SavePurchaseOrderRequest(supplier.Id, null, null, null, [new(mdf.Id, 10m, 100m, rate)], null));
        po = await ActAsync(owner, po.Id, "submit");
        var line = (await owner.GetFromJsonAsync<GoodsReceiptOrderDto>(Uri($"/api/goods-receipts/order/{po.Id}")))!.Lines.Single().PurchaseOrderLineId;
        Task<GoodsReceiptDto> DraftAsync(decimal quantity) => PostAsync<GoodsReceiptDto>(owner, "/api/goods-receipts",
            new SaveGoodsReceiptRequest(null, supplier.Id, po.Id, null, null, null, [new(mdf.Id, line, quantity, quantity, 100m, null)], null));
        Func<Task<HttpResponseMessage>> Post(GoodsReceiptDto g) => () => owner.PostAsJsonAsync(Uri($"/api/goods-receipts/{g.Id}/post"), new GoodsReceiptActionRequest(g.Version));
        Task<HttpStatusCode[]> AtOnceAsync(params Func<Task<HttpResponseMessage>>[] saves) => databases.AtOnceAsync(provider,
            db => db.Suppliers.IgnoreQueryFilters().Where(x => x.Id == supplier.Id).ExecuteUpdateAsync(x => x.SetProperty(r => r.Version, r => r.Version)), saves);
        async Task<decimal> StockAsync() => (await owner.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}")))!.StockOnHand;

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.OK], await AtOnceAsync(Post(await DraftAsync(3m)), Post(await DraftAsync(2m))));
        Assert.Equal(5m, await StockAsync());

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.BadRequest], await AtOnceAsync(Post(await DraftAsync(3m)), Post(await DraftAsync(3m))));
        Assert.Equal(8m, await StockAsync());

        // Close and post at once: a receipt posted first is on the order; after Close nothing comes in.
        var last = await DraftAsync(1m);
        po = (await owner.GetFromJsonAsync<PurchaseOrderDto>(Uri($"/api/purchase-orders/{po.Id}")))!;
        await AtOnceAsync(Post(last), () => owner.PostAsJsonAsync(Uri($"/api/purchase-orders/{po.Id}/close"), new PurchaseOrderActionRequest(null, po.Version)));
        var closed = (await owner.GetFromJsonAsync<PurchaseOrderDto>(Uri($"/api/purchase-orders/{po.Id}")))!.Status;
        var receipt = (await owner.GetFromJsonAsync<GoodsReceiptDto>(Uri($"/api/goods-receipts/{last.Id}")))!;
        Assert.Equal("Closed", closed);
        Assert.Equal(receipt.Status == "Posted" ? 9m : 8m, await StockAsync());
    }

    private static async Task<PurchaseOrderDto> ActAsync(HttpClient client, long id, string action)
    {
        var current = (await client.GetFromJsonAsync<PurchaseOrderDto>(Uri($"/api/purchase-orders/{id}")))!;
        return await PostAsync<PurchaseOrderDto>(client, $"/api/purchase-orders/{id}/{action}", new PurchaseOrderActionRequest(null, current.Version));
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
