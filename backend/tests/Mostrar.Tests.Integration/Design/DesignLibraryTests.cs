using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Design;
using Mostrar.Application.Sales;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Design;

/// <summary>
/// Task D.1 "Done when": the Owner makes a theme from palette swatches; a salesperson adds a Pinterest backdrop and it is
/// marked Reference; a 3 MB model is refused with a clear message. Every test runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class DesignLibraryTests(DatabasesFixture databases)
{
    private static readonly byte[] PngHead = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D];

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Owner_builds_a_theme_salesperson_adds_a_reference_backdrop_and_big_models_are_refused(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        using var accounts = await SignInAsync(api, s.Company.Accounts);

        // The starting rows appear on the first open of an older database: palette, 7 unit types, 5 charges, 9 prop types.
        var library = (await owner.GetFromJsonAsync<DesignLibraryDto>(Uri("/api/design/library")))!;
        Assert.True(library.Colours.Count >= 24);
        Assert.Equal(7, library.UnitTypes.Count);
        Assert.Equal(1490, library.UnitTypes.Single(u => u.Name == "Wall showcase").WidthMm);
        // Task E.6 / F.6: Mostrar's five main types switched on, one of each; the drawer unit and high tower are off.
        Assert.Equal(["Wall showcase", "Dikko board", "Counter", "Niche", "Niche case"], library.UnitTypes.Where(u => u.IsActive).Select(u => u.Name).ToArray());
        Assert.Equal(["Drawer unit", "High tower"], library.UnitTypes.Where(u => !u.IsActive).Select(u => u.Name).ToArray());
        Assert.Equal((600, 1, 1, 900), library.UnitTypes.Single(u => u.Name == "Niche") is var one ? (one.WidthMm, one.NichesAcross, one.NichesDown, one.FromFloorMm!.Value) : default);
        Assert.Equal(50, library.UnitTypes.Single(u => u.Name == "Dikko board").RailGapMm);
        Assert.Equal([150, 500, 850], library.UnitTypes.Single(u => u.Name == "Dikko board").ShelfHeights); // task E.7: 3 rows to start
        Assert.Equal((2, 2, 900), library.UnitTypes.Single(u => u.Name == "Niche case") is var n ? (n.NichesAcross, n.NichesDown, n.FromFloorMm!.Value) : default);
        Assert.Equal((2000, 500, "Box"), library.UnitTypes.Single(u => u.Name == "Counter") is var c ? (c.WidthMm, c.DepthMm, c.Glass) : default);
        Assert.Equal((1950, 3, 0), library.UnitTypes.Single(u => u.Name == "Drawer unit") is var d ? (d.WidthMm, d.DrawerCount, d.GlassHeightMm) : default);
        Assert.Equal(5, library.Charges.Count);
        Assert.All(library.Charges, c => Assert.Equal((0m, s.Gst), (c.DefaultAmount!.Value, c.TaxRateId)));
        Assert.Equal(9, library.Options.PropTypes.Count);

        // Task F.19: "Fill empty levels with" starts Automatic (null); a prop type can be chosen and cleared; an unknown one is refused.
        var counter = library.UnitTypes.Single(u => u.Name == "Counter");
        Assert.All(library.UnitTypes, u => Assert.Null(u.FillPropTypeId));
        var ring = library.Options.PropTypes.Single(p => p.Name == "Ring").Id;
        SaveUnitTypeRequest Save(long? fill, int version) => new(counter.Name, counter.WidthMm, counter.HeightMm, counter.DepthMm, counter.BaseHeightMm, counter.GlassHeightMm,
            counter.ShelfHeights, counter.PlanColour, true, version, counter.Glass, FillPropTypeId: fill);
        var saved = await ReadAsync<UnitTypeDto>(await owner.PutAsJsonAsync(Uri($"/api/design/unit-types/{counter.Id}"), Save(ring, counter.Version)));
        Assert.Equal(ring, saved.FillPropTypeId);
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri($"/api/design/unit-types/{counter.Id}"), Save(counter.Id + 99_999, saved.Version)), "fillPropTypeId");
        Assert.Null((await ReadAsync<UnitTypeDto>(await owner.PutAsJsonAsync(Uri($"/api/design/unit-types/{counter.Id}"), Save(null, saved.Version)))).FillPropTypeId);
        Assert.Equal(library.Colours.Count, (await owner.GetFromJsonAsync<DesignLibraryDto>(Uri("/api/design/library")))!.Colours.Count); // not added twice

        // Rights: the Salesperson reads but cannot change the palette; Accounts cannot open the library.
        Assert.Equal(HttpStatusCode.OK, (await sales.GetAsync(Uri("/api/design/library"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.GetAsync(Uri("/api/design/library"))).StatusCode);
        var newColour = new SavePaletteColourRequest("Teal velvet", "TV1", "Velvet", "#1a6b6b", ["Prop", "Board"], s.Velvet, true, null);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri("/api/design/colours"), newColour)).StatusCode);

        // The Owner adds a colour (hex kept in capitals, linked to the catalogue's Velvet finish) and makes a theme from swatches.
        var teal = await ReadAsync<PaletteColourDto>(await owner.PostAsJsonAsync(Uri("/api/design/colours"), newColour));
        Assert.Equal(("#1A6B6B", "TV1"), (teal.Hex, teal.Code));
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/design/colours"), newColour with { Code = null }), "name"); // same name
        var gold = library.Colours.Single(c => c.Name == "Champagne gold");
        var walnut = library.Colours.Single(c => c.Name == "Walnut");

        // A colour not allowed for a part is refused (walnut is not a prop colour).
        await ExpectFieldErrorAsync(
            owner.PostAsJsonAsync(Uri("/api/design/themes"), new SaveDesignThemeRequest("Wrong", new Dictionary<string, long?> { ["PropBody"] = walnut.Id }, null, true, null)),
            "picks.propBody");
        var theme = await ReadAsync<DesignThemeDto>(await owner.PostAsJsonAsync(Uri("/api/design/themes"), new SaveDesignThemeRequest(
            "Teal and gold", new Dictionary<string, long?> { ["PropBody"] = teal.Id, ["PropMetal"] = gold.Id, ["Cabinet"] = walnut.Id }, null, true, null)));
        Assert.Equal(3, theme.Picks.Count);
        Assert.Equal(teal.Id, theme.Picks["PropBody"]);

        // A colour a theme uses can only be switched off; the theme keeps it.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/design/colours/{teal.Id}"))).StatusCode);
        var tealOff = await ReadAsync<PaletteColourDto>(await owner.PutAsJsonAsync(Uri($"/api/design/colours/{teal.Id}"), newColour with { IsActive = false, Version = teal.Version }));
        Assert.True(tealOff.InUse);
        var renamed = await ReadAsync<DesignThemeDto>(await owner.PutAsJsonAsync(Uri($"/api/design/themes/{theme.Id}"), new SaveDesignThemeRequest(
            "Teal & gold", new Dictionary<string, long?> { ["PropBody"] = teal.Id, ["PropMetal"] = gold.Id }, null, true, theme.Version)));
        Assert.Equal(("Teal & gold", 2), (renamed.Name, renamed.Picks.Count));

        // The Salesperson adds a backdrop picture, with who added it.
        var backdrop = await ReadAsync<BackdropDto>(await sales.PostAsync(Uri("/api/design/backdrops"), BackdropForm(
            "Arch, gold line", "PerSqFt", "450.50", [.. PngHead, 1, 2, 3])));
        Assert.Equal(("PerSqFt", 450.50m), (backdrop.Pricing, backdrop.Rate));
        Assert.Equal(s.Company.Salesperson.FullName, backdrop.AddedBy);
        using (var image = await sales.GetAsync(Uri($"/api/design/backdrops/{backdrop.Id}/image")))
        {
            Assert.Equal("image/png", image.Content.Headers.ContentType?.MediaType);
        }

        // A PDF is not a backdrop; the Salesperson cannot change or delete backdrops (Owner only).
        await ExpectFieldErrorAsync(sales.PostAsync(Uri("/api/design/backdrops"), BackdropForm("Doc", "LumpSum", "0", [.. "%PDF-1.4"u8.ToArray(), 1, 2])), "image");
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.DeleteAsync(Uri($"/api/design/backdrops/{backdrop.Id}"))).StatusCode);

        // Props: a size without H × L × D cannot be a prop; one with all three can, as a photo card.
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/design/props"), new SaveDesignPropRequest(s.FlatVariant, s.NecklaceType, 48, true, null)), "variantId");
        var prop = await ReadAsync<DesignPropDto>(await owner.PostAsJsonAsync(Uri("/api/design/props"), new SaveDesignPropRequest(s.BustVariant, s.NecklaceType, 48, true, null)));
        Assert.Equal(("PhotoCard", 300, 48), (prop.Source, prop.HeightMm!.Value, prop.DefaultPerUnit!.Value));
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/design/props"), new SaveDesignPropRequest(s.BustVariant, s.NecklaceType, null, true, null)), "variantId"); // once per size

        // A 3 MB model is refused with a clear message; a small .glb is kept with its triangle count.
        var tooBig = await UploadModelAsync(owner, prop.Id, new byte[3 * 1024 * 1024]);
        Assert.Equal(HttpStatusCode.BadRequest, tooBig.StatusCode);
        var message = (await tooBig.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors["file"].Single();
        Assert.Equal("This model is 3.0 MB. The largest allowed is 1.5 MB: compress it (meshopt or Draco) or simplify it.", message);
        var notGlb = await UploadModelAsync(owner, prop.Id, [.. PngHead]);
        Assert.Equal(HttpStatusCode.BadRequest, notGlb.StatusCode);
        // Task D.1b: its own size is read; at half the bust's size it fits once scaled to the 300 mm height.
        var withModel = await ReadAsync<DesignPropDto>(await UploadModelAsync(owner, prop.Id, Glb(triangles: 12)));
        Assert.Equal(("Uploaded", 12), (withModel.Source, withModel.Triangles!.Value));
        Assert.Equal((100, 60, 150, (string?)null), (withModel.ModelLengthMm!.Value, withModel.ModelWidthMm!.Value, withModel.ModelHeightMm!.Value, withModel.SizeWarning));
        var tooWide = await ReadAsync<DesignPropDto>(await UploadModelAsync(owner, prop.Id, Glb(triangles: 12, length: 0.15)));
        Assert.Equal("Size check: at 300 mm high the model is 300 × 120 mm (L × D), but the size is 200 × 120 mm.", tooWide.SizeWarning);
        using (var model = await sales.GetAsync(Uri($"/api/design/props/{prop.Id}/model")))
        {
            Assert.Equal("model/gltf-binary", model.Content.Headers.ContentType?.MediaType);

            // Task H.6: the browser keeps it and asks each time; unchanged = 304 without the bytes, a new file is sent, no sign-in = refused.
            Assert.True(model.Headers.CacheControl is { Private: true, NoCache: true });
            async Task<HttpStatusCode> AskAsync(HttpClient who)
            {
                using var ask = new HttpRequestMessage(HttpMethod.Get, Uri($"/api/design/props/{prop.Id}/model"));
                ask.Headers.IfNoneMatch.Add(model.Headers.ETag!);
                using var answer = await who.SendAsync(ask);
                return answer.StatusCode;
            }

            Assert.Equal(HttpStatusCode.NotModified, await AskAsync(sales));
            using var nobody = api.CreateClient();
            Assert.Equal(HttpStatusCode.Unauthorized, await AskAsync(nobody));
            await ReadAsync<DesignPropDto>(await UploadModelAsync(owner, prop.Id, Glb(triangles: 13)));
            Assert.Equal(HttpStatusCode.OK, await AskAsync(sales));
        }

        var removed = await ReadAsync<DesignPropDto>(await owner.DeleteAsync(Uri($"/api/design/props/{prop.Id}/model")));
        Assert.Equal(("PhotoCard", null, null), (removed.Source, removed.ModelHeightMm, removed.SizeWarning));

        // A size that is a prop cannot be removed from its product; a prop type in use cannot be deleted from Lists.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/settings/lists/PropType/items/{s.NecklaceType}"))).StatusCode);

        // The quotation editor offers the extra charges list.
        var quoteOptions = (await sales.GetFromJsonAsync<QuotationOptionsDto>(Uri("/api/quotations/options")))!;
        Assert.Equal(["Design charge", "Installation", "Packing", "Site visit", "Transport"], quoteOptions.ExtraCharges.Select(c => c.Name));
        var charge = library.Charges.Single(c => c.Name == "Transport");
        var percent = await ReadAsync<ExtraChargeDto>(await owner.PutAsJsonAsync(Uri($"/api/design/charges/{charge.Id}"),
            new SaveExtraChargeRequest("Transport", null, 2.5m, s.Gst, null, true, charge.Version)));
        Assert.Equal((null, 2.5m), (percent.DefaultAmount, percent.DefaultPercent));
        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/design/charges"), new SaveExtraChargeRequest("Both", 10m, 2m, s.Gst, null, true, null)), "defaultAmount");
    }

    // ----- Helpers -----

    private sealed record Setup(TestCompany Company, long Gst, long Velvet, long NecklaceType, long BustVariant, long FlatVariant);

    /// <summary>A minimal valid .glb: one mesh whose index list draws the given number of triangles, of the given size in metres.</summary>
    internal static byte[] Glb(int triangles, double length = 0.1, double height = 0.15, double depth = 0.06)
    {
        var size = string.Create(CultureInfo.InvariantCulture, $"[{length},{height},{depth}]");
        var json = $$"""{"asset":{"version":"2.0"},"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],"meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1}]}],"accessors":[{"count":3,"min":[0,0,0],"max":{{size}}},{"count":{{triangles * 3}}}]}""";
        var body = Encoding.UTF8.GetBytes(json.PadRight((json.Length + 3) / 4 * 4));
        var file = new byte[20 + body.Length];
        "glTF"u8.CopyTo(file);
        BitConverter.GetBytes(2u).CopyTo(file, 4);
        BitConverter.GetBytes((uint)file.Length).CopyTo(file, 8);
        BitConverter.GetBytes((uint)body.Length).CopyTo(file, 12);
        "JSON"u8.CopyTo(file.AsSpan(16));
        body.CopyTo(file, 20);
        return file;
    }

    private static MultipartFormDataContent BackdropForm(string name, string pricing, string rate, byte[] image)
    {
        var form = new MultipartFormDataContent
        {
            { new StringContent(name), "name" },
            { new StringContent(pricing), "pricing" },
            { new StringContent(rate), "rate" },
            { new StringContent("true"), "isActive" },
        };
        var file = new ByteArrayContent(image);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "image", "backdrop.png");
        return form;
    }

    /// <summary>Task F.6: an older company (live) gets the five main types once; same-named old types are reused, the rest switched off.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Older_company_gets_the_main_unit_types_once(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider);
        var oldShowcase = new Mostrar.Domain.Design.UnitType(company.CompanyId, "Wall showcase", 1490, 2225, 600, 750, 1200, [400, 800], "#C9A227");
        var island = new Mostrar.Domain.Design.UnitType(company.CompanyId, "Island", 1800, 1050, 900, 900, 150, [], "#5F7F5A");
        db.UnitTypes.AddRange(oldShowcase, island);
        await db.SaveChangesAsync();

        await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
        var types = await db.UnitTypes.IgnoreQueryFilters().Where(u => u.CompanyId == company.CompanyId).AsNoTracking().ToListAsync();
        Assert.Equal(["Counter", "Dikko board", "Niche", "Niche case", "Wall showcase"], types.Where(u => u.IsActive).Select(u => u.Name).Order().ToArray());
        Assert.Equal(oldShowcase.Id, types.Single(u => u.Name == "Wall showcase").Id); // reused, not doubled
        Assert.False(types.Single(u => u.Name == "Island").IsActive);

        // The Owner switches Island back on; the next open leaves it alone.
        var tracked = await db.UnitTypes.IgnoreQueryFilters().SingleAsync(u => u.Id == island.Id);
        tracked.SetActive(true);
        await db.SaveChangesAsync();
        await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
        Assert.True((await db.UnitTypes.IgnoreQueryFilters().AsNoTracking().SingleAsync(u => u.Id == island.Id)).IsActive);
        Assert.Equal(8, await db.UnitTypes.IgnoreQueryFilters().CountAsync(u => u.CompanyId == company.CompanyId));
    }

    private static async Task<HttpResponseMessage> UploadModelAsync(HttpClient client, long propId, byte[] bytes)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "file", "prop.glb");
        return await client.PutAsync(Uri($"/api/design/props/{propId}/model"), form);
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        using (response)
        {
            Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            return (await response.Content.ReadFromJsonAsync<T>())!;
        }
    }

    private static async Task ExpectFieldErrorAsync(Task<HttpResponseMessage> call, string field)
    {
        using var response = await call;
        Assert.True(response.StatusCode == HttpStatusCode.BadRequest, await response.Content.ReadAsStringAsync());
        Assert.Contains(field, (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>A company made before task D.1 (no design rows yet) with the starting lists, GST 18% and two product sizes.</summary>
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
        long Id(MasterList list, string name) => items.Single(m => m.List == list && m.Name == name).Id;

        var product = new Product("UVI-NECK", "UVI neck bust", Id(MasterList.ProductCategory, "Necklace bust"), null, Id(MasterList.Unit, "Nos"), hsn.Id, rate.Id, null);
        SetCompany(product, company.CompanyId);
        db.Products.Add(product);
        await db.SaveChangesAsync();
        var bust = new ProductVariant(product.Id, "H 30 cm", 200, 120, 300, 1000m, null, true);
        var flat = new ProductVariant(product.Id, "Standard", null, null, null, 800m, null, true);
        SetCompany(bust, company.CompanyId);
        SetCompany(flat, company.CompanyId);
        db.ProductVariants.AddRange(bust, flat);
        await db.SaveChangesAsync();

        // The prop types are added by the library's first open; read them back after it.
        await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
        var necklace = await db.MasterItems.IgnoreQueryFilters().SingleAsync(m => m.CompanyId == company.CompanyId && m.List == MasterList.PropType && m.Name == "Necklace");
        await db.PaletteColours.IgnoreQueryFilters().Where(c => c.CompanyId == company.CompanyId).ExecuteDeleteAsync(); // still "older database" for colours
        return new Setup(company, rate.Id, Id(MasterList.Finish, "Velvet"), necklace.Id, bust.Id, flat.Id);
    }

    private static void SetCompany(object entity, long companyId) =>
        entity.GetType().GetProperty("CompanyId")!.SetValue(entity, companyId);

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
