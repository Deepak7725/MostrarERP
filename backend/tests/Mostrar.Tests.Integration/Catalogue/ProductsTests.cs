using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Catalogue;

/// <summary>
/// Task 1.6 "Done when": products appear with photos; a Salesperson cannot see cost price; a bulk +5% update shows a
/// preview first. Every test runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class ProductsTests(DatabasesFixture databases)
{
    private static readonly byte[] PngHead = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D];

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Products_keep_cost_from_the_salesperson_and_save_with_their_sizes(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        using var accounts = await SignInAsync(api, s.Company.Accounts);

        // The 8 starting categories and the Models list exist; options carry the HSN code and GST rate.
        var options = (await owner.GetFromJsonAsync<ProductOptionsDto>(Uri("/api/products/options")))!;
        Assert.Equal(8, options.Categories.Count);
        Assert.Contains(options.Units, u => u.Name == "Nos");
        Assert.True(options.CanSeeCost);
        Assert.False((await sales.GetFromJsonAsync<ProductOptionsDto>(Uri("/api/products/options")))!.CanSeeCost);

        var created = await SaveAsync(owner, HttpMethod.Post, "/api/products", Request(s, "uvi-neck-1", "UVI neck bust") with
        {
            FinishIds = [s.Velvet],
            Variants = [Variant("H 30 cm", 1000m, 600m), Variant("H 35 cm", 1200m, 700m)],
        });
        Assert.Equal("UVI-NECK-1", created.Code); // stored in capitals
        Assert.Equal([s.Velvet], created.FinishIds);
        Assert.Equal(2, created.Variants.Count);
        Assert.Equal(600m, created.Variants[0].CostPrice);

        // The Salesperson sees the product and its sale prices but the JSON has no cost field at all.
        var salesJson = await sales.GetStringAsync(Uri($"/api/products/{created.Id}"));
        Assert.DoesNotContain("costPrice", salesJson, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("1200", salesJson, StringComparison.Ordinal);
        Assert.Contains("costPrice", await accounts.GetStringAsync(Uri($"/api/products/{created.Id}")), StringComparison.OrdinalIgnoreCase);

        // The list shows the price range and no cost; the Salesperson and Accounts can read but not write.
        var list = await ListAsync(sales, "/api/products");
        var row = Assert.Single(list.Items);
        Assert.Equal((1000m, 1200m, 2), (row.PriceFrom, row.PriceTo, row.VariantCount));
        Assert.Equal("Necklace bust", row.Category);
        Assert.DoesNotContain("cost", await sales.GetStringAsync(Uri("/api/products")), StringComparison.OrdinalIgnoreCase);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri("/api/products"), Request(s, "X1", "X"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PutAsJsonAsync(Uri($"/api/products/{created.Id}"), Save(created))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/products/export"))).StatusCode);

        // Edit: change one size, remove one, add one; a stale version is refused.
        var kept = created.Variants[0];
        var edited = await SaveAsync(owner, HttpMethod.Put, $"/api/products/{created.Id}", Save(created) with
        {
            Name = "UVI neck bust (new)",
            Variants = [new SaveVariantRequest(kept.Id, "H 30 cm", 300, 120, 300, 1100m, 650m, true), Variant("H 40 cm", 1500m, null)],
        });
        Assert.Equal(["H 30 cm", "H 40 cm"], edited.Variants.Select(v => v.Label));
        Assert.Equal(kept.Id, edited.Variants[0].Id);
        Assert.Equal((300, 120, 300), (edited.Variants[0].LengthMm, edited.Variants[0].WidthMm, edited.Variants[0].HeightMm));
        Assert.Equal(650m, edited.Variants[0].CostPrice);
        Assert.Null(edited.Variants[1].CostPrice);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(Uri($"/api/products/{created.Id}"), Save(edited) with { Name = "Stale edit", Version = created.Version })).StatusCode);

        // A person without See cost who may edit cannot change cost: the old cost stays, a new size has none.
        await GiveEditAsync(owner, s.Company.SalespersonRoleId);
        using var editor = await SignInAsync(api, s.Company.Salesperson);
        var byEditor = await SaveAsync(editor, HttpMethod.Put, $"/api/products/{created.Id}", Save(edited) with
        {
            Variants = [new SaveVariantRequest(kept.Id, "H 30 cm", 300, 120, 300, 1100m, 1m, true), Variant("H 40 cm", 1500m, 5m) with { Id = edited.Variants[1].Id }, Variant("H 50 cm", 1800m, 9m)],
        });
        Assert.Equal(650m, (await owner.GetFromJsonAsync<ProductDto>(Uri($"/api/products/{created.Id}")))!.Variants[0].CostPrice);
        Assert.Equal(3, byEditor.Variants.Count);
        Assert.Null((await owner.GetFromJsonAsync<ProductDto>(Uri($"/api/products/{created.Id}")))!.Variants[2].CostPrice);

        // Field and rule checks.
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/products"), Request(s, "A2", "A") with { Variants = [] }), "variants");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/products"), Request(s, "A2", "") ), "name");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/products"), Request(s, "A2", "A") with { Variants = [Variant("S", -5m, null)] }), "variants[0].salePrice");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/products"), Request(s, "uvi-neck-1", "Same code")), "code");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/products"), Request(s, "A3", "A") with { CategoryId = s.Velvet }), "categoryId");
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/products"), Request(s, "A3", "A") with { Variants = [Variant("Same", 1m, null), Variant("same", 2m, null)] }), "variants[1].label");
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await owner.PostAsJsonAsync(Uri("/api/products"), Request(s, "A4", "A") with { Variants = [Variant("S", 1m, null) with { IsActive = false }] })).StatusCode);

        // Another company sees nothing.
        var stranger = await TestCompany.CreateAsync(databases, provider);
        using var strangerOwner = await SignInAsync(api, stranger.Owner);
        Assert.Equal(0, (await ListAsync(strangerOwner, "/api/products?showInactive=true")).Total);
        Assert.Equal(HttpStatusCode.NotFound, (await strangerOwner.GetAsync(Uri($"/api/products/{created.Id}"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Products_have_photos_search_filters_export_and_switch_off(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);

        var bust = await SaveAsync(owner, HttpMethod.Post, "/api/products", Request(s, "BUST-1", "Short neck bust") with { ModelId = s.Model, Variants = [Variant("Standard", 900m, 500m)] });
        var tray = await SaveAsync(owner, HttpMethod.Post, "/api/products", Request(s, "TRAY-1", "Ring tray") with { CategoryId = s.Tray, Variants = [Variant("Standard", 400m, 200m)] });
        Assert.Null(bust.MainPhotoId);

        // Photos are the product's attachments; the oldest one is the main photo until another is chosen.
        var first = await UploadAsync(owner, bust.Id, "front.jpg");
        var second = await UploadAsync(owner, bust.Id, "side.jpg");
        Assert.Equal(first, (await owner.GetFromJsonAsync<ProductDto>(Uri($"/api/products/{bust.Id}")))!.MainPhotoId);
        var changed = await owner.PutAsJsonAsync(Uri($"/api/products/{bust.Id}/main-photo"), new SetMainPhotoRequest(second));
        Assert.Equal(second, (await changed.Content.ReadFromJsonAsync<ProductDto>())!.MainPhotoId);
        Assert.Equal(second, (await ListAsync(sales, "/api/products?search=bust")).Items.Single().MainPhotoId);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync(Uri($"/api/products/{tray.Id}/main-photo"), new SetMainPhotoRequest(second))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PutAsJsonAsync(Uri($"/api/products/{bust.Id}/main-photo"), new SetMainPhotoRequest(first))).StatusCode);

        // Filters, search (code, name, category, model), sort.
        Assert.Equal(["Short neck bust"], (await ListAsync(owner, $"/api/products?categoryId={s.Bust}")).Items.Select(p => p.Name));
        Assert.Equal(["Short neck bust"], (await ListAsync(owner, $"/api/products?modelId={s.Model}")).Items.Select(p => p.Name));
        Assert.Equal(["Ring tray"], (await ListAsync(owner, "/api/products?search=ring/bangle")).Items.Select(p => p.Name));
        Assert.Equal(["Short neck bust"], (await ListAsync(owner, "/api/products?search=uvi")).Items.Select(p => p.Name));
        Assert.Equal(["TRAY-1", "BUST-1"], (await ListAsync(owner, "/api/products?sort=-code")).Items.Select(p => p.Code));

        // The top-bar search finds products for anyone who may view them.
        var groups = (await sales.GetFromJsonAsync<List<SearchGroupDto>>(Uri("/api/search?q=tray")))!;
        Assert.Equal("/products/" + tray.Id, groups.Single(g => g.Group == "Products").Hits.Single().Url);

        // Export: Excel with the listed columns and no cost.
        using (var export = await owner.GetAsync(Uri("/api/products/export?sort=code")))
        {
            Assert.Equal(HttpStatusCode.OK, export.StatusCode);
            using var book = new XLWorkbook(await export.Content.ReadAsStreamAsync());
            var sheet = book.Worksheet(1);
            Assert.Equal("Code", sheet.Cell(1, 1).GetString());
            Assert.Equal("BUST-1", sheet.Cell(2, 1).GetString());
            Assert.DoesNotContain(sheet.Row(1).CellsUsed(), c => c.GetString().Contains("ost", StringComparison.Ordinal));
        }

        // Switched-off products leave the list unless asked for; a used list item can no longer be deleted.
        var off = await SaveAsync(owner, HttpMethod.Put, $"/api/products/{tray.Id}", Save(tray) with { IsActive = false });
        Assert.False(off.IsActive);
        Assert.Equal(1, (await ListAsync(owner, "/api/products")).Total);
        Assert.Equal(2, (await ListAsync(owner, "/api/products?showInactive=true")).Total);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/settings/lists/ProductCategory/items/{s.Bust}"))).StatusCode);

        // Photos and the sales-price activity share the page kit: the Activity has the upload lines.
        var activity = (await owner.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/product/{bust.Id}/activity")))!;
        Assert.Equal(2, activity.Items.Count(a => a.Text.Contains("jpg", StringComparison.Ordinal)));
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri("/api/records/product/999999/activity"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_price_update_shows_a_preview_first_and_changes_sale_prices_only(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);

        var bust = await SaveAsync(owner, HttpMethod.Post, "/api/products", Request(s, "BUST-1", "Neck bust") with
        {
            Variants = [Variant("Small", 1250m, 700m), Variant("Large", 2000m, 900m)],
        });
        var tray = await SaveAsync(owner, HttpMethod.Post, "/api/products", Request(s, "TRAY-1", "Ring tray") with { CategoryId = s.Tray, Variants = [Variant("Standard", 400m, 200m)] });

        // Preview: +5% on busts only, rounded to the rupee (1312.50 → 1313), nothing is saved.
        var request = new PriceUpdateRequest(s.Bust, 5m);
        var preview = (await (await owner.PostAsJsonAsync(Uri("/api/products/price-update/preview"), request)).Content.ReadFromJsonAsync<PriceUpdatePreviewDto>())!;
        Assert.Equal((2, 1), (preview.Total, preview.Products));
        Assert.Equal([(1250m, 1313m), (2000m, 2100m)], preview.Rows.Select(r => (r.OldPrice, r.NewPrice)));
        Assert.Equal(1250m, (await owner.GetFromJsonAsync<ProductDto>(Uri($"/api/products/{bust.Id}")))!.Variants[0].SalePrice);

        // The preview must be confirmed with the same count; a different count (things changed) is refused.
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Uri("/api/products/price-update"), new ApplyPriceUpdateRequest(s.Bust, 5m, 3))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/products/price-update"), new ApplyPriceUpdateRequest(s.Bust, 5m, 0))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri("/api/products/price-update"), new ApplyPriceUpdateRequest(s.Bust, 5m, 2))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri("/api/products/price-update/preview"), request)).StatusCode);

        var done = (await (await owner.PostAsJsonAsync(Uri("/api/products/price-update"), new ApplyPriceUpdateRequest(s.Bust, 5m, 2))).Content.ReadFromJsonAsync<PriceUpdateResultDto>())!;
        Assert.Equal((2, 1), (done.Variants, done.Products));
        var after = (await owner.GetFromJsonAsync<ProductDto>(Uri($"/api/products/{bust.Id}")))!;
        Assert.Equal([1313m, 2100m], after.Variants.Select(v => v.SalePrice));
        Assert.Equal([700m, 900m], after.Variants.Select(v => v.CostPrice)); // cost never changes
        Assert.Equal(400m, (await owner.GetFromJsonAsync<ProductDto>(Uri($"/api/products/{tray.Id}")))!.Variants[0].SalePrice);
        var activity = (await owner.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/product/{bust.Id}/activity")))!;
        Assert.Contains(activity.Items, a => a.Text.Contains("+5%", StringComparison.Ordinal));

        // All categories at once, and a cut (−10% of 400 = 360); the whole change is refused if a price would reach zero.
        var all = (await (await owner.PostAsJsonAsync(Uri("/api/products/price-update/preview"), new PriceUpdateRequest(null, -10m))).Content.ReadFromJsonAsync<PriceUpdatePreviewDto>())!;
        Assert.Equal((3, 2), (all.Total, all.Products));
        Assert.Equal(360m, all.Rows.Single(r => r.Code == "TRAY-1").NewPrice);
        using (var tooBig = await owner.PostAsJsonAsync(Uri("/api/products/price-update/preview"), new PriceUpdateRequest(null, 500m)))
        {
            Assert.Equal(HttpStatusCode.BadRequest, tooBig.StatusCode);
        }

        // A cheap size: -90% of ₹1 would be ₹0, so the preview is refused.
        var trayNow = (await owner.GetFromJsonAsync<ProductDto>(Uri($"/api/products/{tray.Id}")))!;
        await SaveAsync(owner, HttpMethod.Put, $"/api/products/{tray.Id}", Save(trayNow) with { Variants = [new SaveVariantRequest(trayNow.Variants[0].Id, "Standard", null, null, null, 1m, null, true)] });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri("/api/products/price-update/preview"), new PriceUpdateRequest(s.Tray, -90m))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/products/price-update/preview"), new PriceUpdateRequest(null, 0m))).StatusCode);
    }

    // ---- helpers ----

    private sealed record Setup(TestCompany Company, long Bust, long Tray, long Model, long Velvet, long Nos, long Hsn, long Gst);

    private static SaveProductRequest Request(Setup s, string code, string name) =>
        new(code, name, s.Bust, null, s.Nos, s.Hsn, s.Gst, null, null, null, true, [Variant("Standard", 100m, null)], null);

    private static SaveVariantRequest Variant(string label, decimal price, decimal? cost) => new(null, label, null, null, null, price, cost, true);

    /// <summary>The form sends back what it loaded: same ids, same version.</summary>
    private static SaveProductRequest Save(ProductDto p) =>
        new(p.Code, p.Name, p.CategoryId, p.ModelId, p.UnitId, p.HsnCodeId, p.TaxRateId, p.Description, p.FinishIds, p.ColourIds, p.IsActive,
            [.. p.Variants.Select(v => new SaveVariantRequest(v.Id, v.Label, v.LengthMm, v.WidthMm, v.HeightMm, v.SalePrice, v.CostPrice, v.IsActive))], p.Version);

    private static async Task<ProductDto> SaveAsync(HttpClient client, HttpMethod method, string path, SaveProductRequest body)
    {
        using var request = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body) };
        using var response = await client.SendAsync(request);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<ProductDto>())!;
    }

    private static async Task<long> UploadAsync(HttpClient client, long productId, string fileName)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent([.. PngHead, 1, 2, 3]);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "file", fileName);
        using var response = await client.PostAsync(Uri($"/api/records/product/{productId}/attachments"), form);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("id").GetInt64();
    }

    private static async Task<PagedResult<ProductListItemDto>> ListAsync(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<PagedResult<ProductListItemDto>>(Uri(path)))!;

    private static async Task ExpectFieldErrorAsync(Task<HttpResponseMessage> call, string field)
    {
        using var response = await call;
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(field, (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>Gives the Salesperson role Edit on Products (no See cost), to prove cost cannot be changed without that right.</summary>
    private static async Task GiveEditAsync(HttpClient owner, long roleId)
    {
        var role = (await owner.GetFromJsonAsync<RoleDto>(Uri($"/api/settings/roles/{roleId}")))!;
        var grants = role.Grants.Where(g => g.ScreenKey != Mostrar.Application.Permissions.Products)
            .Append(new RoleGrantDto(Mostrar.Application.Permissions.Products, ["view", "edit"], "All")).ToList();
        using var saved = await owner.PutAsJsonAsync(Uri($"/api/settings/roles/{roleId}"),
            new SaveRoleRequest(role.Name, role.Description, role.CanSeeCost, role.MaxDiscountPercent, role.PoApprovalLimit, grants, role.Version));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
    }

    /// <summary>A test company with the starting lists, an HSN code and a GST rate.</summary>
    private async Task<Setup> SetUpAsync(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider);
        MasterSeeder.AddStartingItems(db, company.CompanyId);
        var rate = new TaxRate(company.CompanyId, 18m, 1, true);
        var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
        db.TaxRates.Add(rate);
        db.HsnCodes.Add(hsn);
        db.MasterItems.Add(new MasterItem(company.CompanyId, MasterList.ProductModel, "UVI Neck", null, 1));
        await db.SaveChangesAsync();
        var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
        long Id(MasterList list, string name) => items.Single(m => m.List == list && m.Name == name).Id;
        return new Setup(company, Id(MasterList.ProductCategory, "Necklace bust"), Id(MasterList.ProductCategory, "Ring/bangle tray"),
            Id(MasterList.ProductModel, "UVI Neck"), Id(MasterList.Finish, "Velvet"), Id(MasterList.Unit, "Nos"), hsn.Id, rate.Id);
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
