using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Inventory;

/// <summary>
/// Task 3.1 "Done when": the stock ledger and stock on hand are correct after opening stock; the average cost is correct
/// (the averaging itself is in Tests.Unit/MaterialStockTests). Runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class MaterialsTests(DatabasesFixture databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Opening_stock_fills_the_ledger_and_low_stock_filter(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long board, nos, sqft;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            Assert.Equal(8, items.Count(m => m.List == MasterList.MaterialCategory)); // seeded for new installs
            board = items.Single(m => m.List == MasterList.MaterialCategory && m.Name == "Board").Id;
            nos = items.Single(m => m.List == MasterList.Unit && m.Name == "Nos").Id;
            sqft = items.Single(m => m.List == MasterList.Unit && m.Name == "Sqft").Id;
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var accounts = await SignInAsync(api, company.Accounts);
        using var sales = await SignInAsync(api, company.Salesperson);
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(5.5));

        // A material with opening stock: one Opening line, stock = qty, average cost = rate.
        var mdf = await SaveAsync(owner, HttpMethod.Post, "/api/materials",
            Request("mdf-18", "MDF board 18 mm", board, nos) with { MinimumStock = 10m, OpeningQuantity = 25.5m, OpeningRate = 1250m, OpeningDate = today.AddDays(-1) });
        Assert.Equal("MDF-18", mdf.Code);
        Assert.Equal((25.5m, 1250m, 31875m), (mdf.StockOnHand, mdf.AverageCost, mdf.StockValue));
        Assert.True(mdf.CanChangeOpening);
        Assert.False(mdf.IsLow);
        var ledger = (await owner.GetFromJsonAsync<PagedResult<StockLedgerLineDto>>(Uri($"/api/materials/{mdf.Id}/ledger")))!;
        var line = Assert.Single(ledger.Items);
        Assert.Equal((StockMovementType.Opening, 25.5m, 0m, 25.5m, 1250m), (line.Type, line.QuantityIn, line.QuantityOut, line.Balance, line.Rate));

        // Changing the opening while it is the only line moves stock and cost with it; the unit is now fixed.
        var changed = await SaveAsync(owner, HttpMethod.Put, $"/api/materials/{mdf.Id}", Save(mdf) with { OpeningQuantity = 8m, OpeningRate = 1300m });
        Assert.Equal((8m, 1300m, true), (changed.StockOnHand, changed.AverageCost, changed.IsLow)); // 8 ≤ minimum 10
        Assert.Single((await owner.GetFromJsonAsync<PagedResult<StockLedgerLineDto>>(Uri($"/api/materials/{mdf.Id}/ledger")))!.Items);
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri($"/api/materials/{mdf.Id}"), Save(changed) with { UnitId = sqft }), "unitId");

        // Stock on hand always equals the sum of the ledger.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            var sum = await db.StockMovements.IgnoreQueryFilters().Where(s => s.MaterialId == mdf.Id && !s.IsDeleted).SumAsync(s => s.QuantityIn - s.QuantityOut);
            Assert.Equal(changed.StockOnHand, sum);
        }

        // A material with no opening stock; a duplicate code, a future date and a missing rate are refused.
        await SaveAsync(owner, HttpMethod.Post, "/api/materials", Request("FOAM-5", "Foam 5 mm", board, sqft));
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/materials"), Request("mdf-18", "Again", board, nos)), "code");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/materials"),
            Request("X1", "X", board, nos) with { OpeningQuantity = 1m, OpeningRate = 1m, OpeningDate = today.AddDays(1) }), "openingDate");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/materials"),
            Request("X2", "X", board, nos) with { OpeningQuantity = 1m, OpeningDate = today }), "openingRate");

        // Low-stock filter; Accounts reads (with cost), Salesperson has no access, nobody but the Owner writes.
        var low = (await accounts.GetFromJsonAsync<PagedResult<MaterialListItemDto>>(Uri("/api/materials?lowStock=true")))!;
        Assert.Equal(["MDF-18"], low.Items.Select(m => m.Code));
        Assert.Equal(2, (await accounts.GetFromJsonAsync<PagedResult<MaterialListItemDto>>(Uri("/api/materials")))!.Total);
        Assert.Contains("averageCost", await accounts.GetStringAsync(Uri("/api/materials")), StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/materials"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri("/api/materials"), Request("Y", "Y", board, nos))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/materials/export?lowStock=true"))).StatusCode);
    }

    private static SaveMaterialRequest Request(string code, string name, long category, long unit) =>
        new(code, name, category, unit, null, null, null, null, true, null, null, null, null);

    private static SaveMaterialRequest Save(MaterialDto m) =>
        new(m.Code, m.Name, m.CategoryId, m.UnitId, m.MinimumStock, m.ReorderQuantity, m.HsnCodeId, m.TaxRateId, m.IsActive,
            m.OpeningQuantity, m.OpeningRate, m.OpeningDate, m.Version);

    private static async Task<MaterialDto> SaveAsync(HttpClient client, HttpMethod method, string path, SaveMaterialRequest body)
    {
        using var request = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body) };
        using var response = await client.SendAsync(request);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<MaterialDto>())!;
    }

    private static async Task ExpectFieldErrorAsync(Task<HttpResponseMessage> call, string field)
    {
        using var response = await call;
        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains($"\"{field}\"", body, StringComparison.Ordinal);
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
