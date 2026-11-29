using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Import;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Settings;

/// <summary>
/// Task 5.3 "Done when": customers, products, materials and opening stock import from Excel with a check run first,
/// all or nothing, adding only. Runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class DataImportTests(DatabasesFixture databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Four_imports_check_first_then_save_all_or_nothing(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            db.TaxRates.Add(new TaxRate(company.CompanyId, 18m, 1, true));
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var accounts = await SignInAsync(api, company.Accounts);

        // Customers: a check keeps nothing, the import saves both, a second upload is refused (adds only).
        var customers = Book(
            ["Business name *", "Address line 1 *", "City *", "State", "Contact name *", "Mobile *", "Payment terms (days)"],
            ["Asha Jewels", "12 Big Street", "Coimbatore", "Tamil Nadu", "Asha", "9876543210", "30"],
            ["Bright Gold", "4 Mount Road", "Chennai", "33", "Bala", "9123456780", ""]);
        var check = await RunAsync(owner, "Customers", customers, save: false);
        Assert.Equal((2, 2, false, 0), (check.RowsRead, check.Created, check.Saved, check.Errors.Count));
        Assert.Equal(0, await CountAsync(provider, db => db.Customers.IgnoreQueryFilters().CountAsync(c => c.CompanyId == company.CompanyId)));
        var saved = await RunAsync(owner, "Customers", customers, save: true);
        Assert.True(saved.Saved, Describe(saved));
        Assert.Equal(2, await CountAsync(provider, db => db.Customers.IgnoreQueryFilters().CountAsync(c => c.CompanyId == company.CompanyId)));
        Assert.Equal(2, await CountAsync(provider, db => db.CustomerContacts.IgnoreQueryFilters().CountAsync(c => c.CompanyId == company.CompanyId)));
        var again = await RunAsync(owner, "Customers", customers, save: true);
        Assert.False(again.Saved);
        Assert.Equal([2, 3], again.Errors.Select(e => e.Row));

        // One bad row stops the whole file: nothing from the good row is kept.
        var mixed = Book(
            ["Business name *", "Address line 1 *", "City *", "State", "Contact name *", "Mobile *"],
            ["Good Co", "1 Lane", "Salem", "Tamil Nadu", "Gita", "9000000001"],
            ["Bad Co", "2 Lane", "Salem", "Nowhere", "Hari", "123"]);
        var refused = await RunAsync(owner, "Customers", mixed, save: true);
        Assert.False(refused.Saved);
        Assert.Contains(refused.Errors, e => e.Row == 3 && e.Column == "State");
        Assert.Equal(2, await CountAsync(provider, db => db.Customers.IgnoreQueryFilters().CountAsync(c => c.CompanyId == company.CompanyId)));

        // Products: two rows with one code are two sizes of one product; the new category and HSN code are added.
        var products = Book(
            ["Product code *", "Product name *", "Category *", "Unit *", "HSN code *", "GST % *", "Size label", "Length (cm)", "Sale price *"],
            ["bust-1", "Neck bust", "Busts", "Nos", "9403", "18", "Small", "20", "450"],
            ["BUST-1", "Neck bust", "Busts", "Nos", "9403", "18", "Large", "30.5", "650"]);
        var productRun = await RunAsync(owner, "Products", products, save: true);
        Assert.True(productRun.Saved, Describe(productRun));
        Assert.Equal(1, productRun.Created);
        Assert.Equal(2, productRun.Notes.Count);
        Assert.Equal(2, await CountAsync(provider, db => db.ProductVariants.IgnoreQueryFilters().CountAsync(v => v.CompanyId == company.CompanyId && v.LengthMm == 200 || v.LengthMm == 305)));
        Assert.False((await RunAsync(owner, "Products", products, save: true)).Saved);

        // Materials, then opening stock on them (once only).
        var materials = Book(
            ["Material code *", "Material name *", "Category *", "Unit *", "Minimum stock"],
            ["mdf-18", "MDF board 18 mm", "Board", "Nos", "10"],
            ["FOAM-5", "Foam 5 mm", "Board", "Sqft", ""]);
        var materialRun = await RunAsync(owner, "Materials", materials, save: true);
        Assert.True(materialRun.Saved, Describe(materialRun));
        var stock = Book(
            ["Material code *", "Date *", "Quantity *", "Rate *"],
            ["MDF-18", "31-Oct-2026", "25.5", "1250"],
            ["FOAM-5", "31/10/2026", "100", "40"]);
        var stockRun = await RunAsync(owner, "OpeningStock", stock, save: true);
        Assert.True(stockRun.Saved, Describe(stockRun));
        Assert.Equal(31875m + 4000m, await SumValueAsync(provider, company.CompanyId));
        Assert.False((await RunAsync(owner, "OpeningStock", stock, save: true)).Saved);

        // Template downloads; only the Owner may import.
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/import/Customers/template"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.GetAsync(Uri("/api/import/Customers/template"))).StatusCode);
    }

    private static string Describe(ImportReportDto report) =>
        string.Join("; ", report.Errors.Select(e => $"row {e.Row} {e.Column}: {e.Message}"));

    private async Task<int> CountAsync(DatabaseProvider provider, Func<AppDbContext, Task<int>> count)
    {
        await using var db = await databases.CreateContextAsync(provider);
        return await count(db);
    }

    private async Task<decimal> SumValueAsync(DatabaseProvider provider, long companyId)
    {
        await using var db = await databases.CreateContextAsync(provider);
        return (await db.Materials.IgnoreQueryFilters().Where(m => m.CompanyId == companyId).ToListAsync()).Sum(m => m.StockOnHand * m.AverageCost);
    }

    private static byte[] Book(string[] headings, params string[][] rows)
    {
        using var workbook = new XLWorkbook();
        var sheet = workbook.Worksheets.Add("Data");
        for (var c = 0; c < headings.Length; c++)
        {
            sheet.Cell(1, c + 1).Value = headings[c];
        }

        for (var r = 0; r < rows.Length; r++)
        {
            for (var c = 0; c < rows[r].Length; c++)
            {
                sheet.Cell(r + 2, c + 1).Value = rows[r][c];
            }
        }

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }

    private static async Task<ImportReportDto> RunAsync(HttpClient client, string kind, byte[] file, bool save)
    {
        using var content = new MultipartFormDataContent();
        using var bytes = new ByteArrayContent(file);
        bytes.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        content.Add(bytes, "file", "import.xlsx");
        using var response = await client.PostAsync(Uri($"/api/import/{kind}?save={save}"), content);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<ImportReportDto>())!;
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
