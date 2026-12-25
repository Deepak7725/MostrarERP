using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Auth;
using Mostrar.Application.Numbering;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Organisation;
using Mostrar.Infrastructure.Numbering;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Settings;

/// <summary>
/// Task 0.9 "Done when": 50 saves at the same moment get 50 unique numbers, and QT/{SEQ:4} gives QT/0001.
/// Every test runs on SQL Server and on PostgreSQL.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class NumberingTests(DatabasesFixture databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Fifty_saves_at_once_get_fifty_different_numbers(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        var user = new TestUser(company.Owner.Id, company.CompanyId);

        // Nobody opened the Numbering screen yet: the first saves also create the series and counter.
        var numbers = await Task.WhenAll(Enumerable.Range(0, 50).Select(_ => Task.Run(() => SaveDocumentAsync(provider, user, DocumentType.Quotation))));

        Assert.Equal(50, numbers.Distinct().Count());
        Assert.Equal(Enumerable.Range(1, 50).Select(i => $"QT/{i:0000}").Order(), numbers.Order());
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_failed_save_gives_its_number_back(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        var user = new TestUser(company.Owner.Id, company.CompanyId);
        Assert.Equal("INV/0001", await SaveDocumentAsync(provider, user, DocumentType.Invoice));

        await using (var db = await databases.CreateContextAsync(provider, user))
        {
            await using var tx = await db.Database.BeginTransactionAsync();
            Assert.Equal("INV/0002", await new NumberingService(db, user, Clock).NextAsync(DocumentType.Invoice, null, default));
            await tx.RollbackAsync();
        }

        Assert.Equal("INV/0002", await SaveDocumentAsync(provider, user, DocumentType.Invoice));

        // Outside a transaction the engine refuses to work.
        await using var plain = await databases.CreateContextAsync(provider, user);
        await Assert.ThrowsAsync<InvalidOperationException>(() => new NumberingService(plain, user, Clock).NextAsync(DocumentType.Invoice, null, default));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Owner_sets_formats_and_next_numbers_per_branch(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        var user = new TestUser(company.Owner.Id, company.CompanyId);
        long cbe;
        await using (var db = await databases.CreateContextAsync(provider, user))
        {
            var branch = new Branch(company.CompanyId, "Coimbatore", $"C{Random.Shared.Next(1000, 9999)}");
            db.Branches.Add(branch);
            await db.SaveChangesAsync();
            cbe = branch.Id;
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var list = (await owner.GetFromJsonAsync<List<NumberSeriesDto>>(Uri("/api/settings/numbering")))!;
        Assert.Equal(13, list.Count);
        var quotation = list.Single(s => s.Type == "Quotation");
        Assert.Equal("QT/{SEQ:4}", quotation.Format);
        Assert.Equal("QT/0001", Assert.Single(quotation.Counters).NextExample);

        // Two numbers used, then the Owner moves on to 118 (continuing from the old system).
        await SaveDocumentAsync(provider, user, DocumentType.Quotation);
        await SaveDocumentAsync(provider, user, DocumentType.Quotation);
        quotation = await GetAsync(owner, "Quotation");
        var shared = Assert.Single(quotation.Counters);
        Assert.Equal(2, shared.LastUsed);

        using (var lower = await owner.PutAsJsonAsync(Uri("/api/settings/numbering/quotation"),
            new SaveNumberSeriesRequest("QT/{SEQ:4}", false, [new SetNextNumberRequest(null, 2, shared.Version)], quotation.Version)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, lower.StatusCode);   // never at or below the last number used
        }

        quotation = await SaveAsync(owner, "quotation",
            new SaveNumberSeriesRequest("QT/{SEQ:4}", false, [new SetNextNumberRequest(null, 118, shared.Version)], quotation.Version));
        Assert.Equal("QT/0118", Assert.Single(quotation.Counters).NextExample);
        Assert.Equal("QT/0118", await SaveDocumentAsync(provider, user, DocumentType.Quotation));

        // Separate numbers per branch: needs {BR}, then each branch counts on from the shared counter.
        quotation = await GetAsync(owner, "Quotation");
        using (var noBranch = await owner.PutAsJsonAsync(Uri("/api/settings/numbering/quotation"),
            new SaveNumberSeriesRequest("QT/{SEQ:4}", true, null, quotation.Version)))
        {
            Assert.Equal(HttpStatusCode.BadRequest, noBranch.StatusCode);
        }

        quotation = await SaveAsync(owner, "quotation", new SaveNumberSeriesRequest("QT/{BR}/{SEQ:4}", true, null, quotation.Version));
        Assert.True(quotation.PerBranch);
        Assert.Equal(2, quotation.Counters.Count);                             // Head office and Coimbatore
        var cbeNumber = await SaveDocumentAsync(provider, user, DocumentType.Quotation, cbe);
        Assert.EndsWith("/0119", cbeNumber, StringComparison.Ordinal);

        // Another document type can't take the same format.
        var invoice = await GetAsync(owner, "Invoice");
        using (var clash = await owner.PutAsJsonAsync(Uri("/api/settings/numbering/invoice"),
            new SaveNumberSeriesRequest("QT/{BR}/{SEQ:6}", false, null, invoice.Version)))
        {
            Assert.Equal(HttpStatusCode.BadRequest, clash.StatusCode);
        }

        // Stale version: someone else saved first.
        using (var stale = await owner.PutAsJsonAsync(Uri("/api/settings/numbering/quotation"),
            new SaveNumberSeriesRequest("QT/{BR}/{SEQ:4}", true, null, quotation.Version - 1)))
        {
            Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        }

        // Unknown document type.
        Assert.Equal(HttpStatusCode.NotFound,
            (await owner.PutAsJsonAsync(Uri("/api/settings/numbering/7"), new SaveNumberSeriesRequest("X/{SEQ}", false, null, 1))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Only_the_Owner_changes_the_next_number(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);

        // Salesperson is given Numbering view + edit, but is not full access like the Owner.
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(company.Owner.Id, company.CompanyId)))
        {
            db.RolePermissions.Add(new RolePermission(company.CompanyId, company.SalespersonRoleId, Permissions.SettingsNumbering,
                PermissionActions.View | PermissionActions.Edit, DataScope.All));
            await db.SaveChangesAsync();
        }

        using var sales = await SignInAsync(api, company.Salesperson);
        var receipt = await GetAsync(sales, "Receipt");
        var counter = Assert.Single(receipt.Counters);

        // The format can be changed…
        receipt = await SaveAsync(sales, "receipt", new SaveNumberSeriesRequest("RCP/{SEQ:5}", false, null, receipt.Version));
        Assert.Equal("RCP/00001", Assert.Single(receipt.Counters).NextExample);

        // …but not the next number.
        using var next = await sales.PutAsJsonAsync(Uri("/api/settings/numbering/receipt"),
            new SaveNumberSeriesRequest("RCP/{SEQ:5}", false, [new SetNextNumberRequest(null, 50, counter.Version)], receipt.Version));
        Assert.Equal(HttpStatusCode.Forbidden, next.StatusCode);

        // Accounts has no Numbering rights at all.
        using var accounts = await SignInAsync(api, company.Accounts);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.GetAsync(Uri("/api/settings/numbering"))).StatusCode);
    }

    /// <summary>Task H.1: GST allows 16 characters on an invoice or credit note. Settings refuses a format that soon passes it, and no longer number is ever given.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Invoice_and_credit_note_numbers_stay_within_16_characters(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        var user = new TestUser(company.Owner.Id, company.CompanyId);
        long head, cbe;
        await using (var db = await databases.CreateContextAsync(provider, user))
        {
            var old = await db.Branches.SingleAsync();
            old.SetCode("HO");
            head = old.Id;

            var branch = new Branch(company.CompanyId, "Coimbatore", "COIMB");
            db.Branches.Add(branch);
            await db.SaveChangesAsync();
            cbe = branch.Id;
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        async Task RefusedAsync(string type, SaveNumberSeriesRequest request)
        {
            using var response = await owner.PutAsJsonAsync(Uri($"/api/settings/numbering/{type}"), request);
            var body = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == HttpStatusCode.BadRequest, body);
            Assert.Contains("GST allows 16", body, StringComparison.Ordinal);
        }

        // 16 is fine, 17 is not; the longest branch code counts; other documents keep their own limit.
        var invoice = await GetAsync(owner, "Invoice");
        await RefusedAsync("invoice", new SaveNumberSeriesRequest("MOSTRARINV/26/{SEQ:4}", false, null, invoice.Version)); // 18
        await RefusedAsync("invoice", new SaveNumberSeriesRequest("INVO/{BR}/A/{SEQ:4}", true, null, invoice.Version));    // INVO/COIMB/A/1000
        await RefusedAsync("invoice", new SaveNumberSeriesRequest("MOSTRARINV/{SEQ:4}", false,
            [new SetNextNumberRequest(null, 99_500, Assert.Single(invoice.Counters).Version)], invoice.Version));              // passes 99,999 soon
        invoice = await SaveAsync(owner, "invoice", new SaveNumberSeriesRequest("INV/{BR}/A/{SEQ:4}", true, null, invoice.Version));
        Assert.Equal("INV/COIMB/A/0001", await SaveDocumentAsync(provider, user, DocumentType.Invoice, cbe));
        await RefusedAsync("creditNote", new SaveNumberSeriesRequest("CREDITNOTE/26/{SEQ:4}", false, null, (await GetAsync(owner, "CreditNote")).Version));
        await SaveAsync(owner, "quotation", new SaveNumberSeriesRequest("QUOTATION/COIMBATORE/{SEQ:4}", false, null, (await GetAsync(owner, "Quotation")).Version));

        // A format saved earlier that grows past 16: the number is not given, and the counter does not move.
        await using (var db = await databases.CreateContextAsync(provider, user))
        {
            await db.NumberCounters.Where(c => c.DocumentType == DocumentType.Invoice && c.BranchId == cbe).ExecuteUpdateAsync(x => x.SetProperty(c => c.NextNumber, 10_000));
        }

        var refused = await Assert.ThrowsAsync<Mostrar.Application.Errors.BusinessRuleException>(() => SaveDocumentAsync(provider, user, DocumentType.Invoice, cbe));
        Assert.Contains("INV/COIMB/A/10000", refused.Message, StringComparison.Ordinal);
        Assert.Equal(10_000, (await GetAsync(owner, "Invoice")).Counters.Single(c => c.BranchId == cbe).NextNumber);
        Assert.Equal("INV/HO/A/0001", await SaveDocumentAsync(provider, user, DocumentType.Invoice, head));
    }

    // ---- helpers ----

    private static readonly TestClock Clock = new(DateTime.UtcNow);

    /// <summary>What a document service will do: open a transaction, take a number, save, commit.</summary>
    private async Task<string> SaveDocumentAsync(DatabaseProvider provider, TestUser user, DocumentType type, long? branchId = null)
    {
        await using var db = await databases.CreateContextAsync(provider, user);
        await using var tx = await db.Database.BeginTransactionAsync();
        var number = await new NumberingService(db, user, Clock).NextAsync(type, branchId, default);
        await db.SaveChangesAsync();
        await tx.CommitAsync();
        return number;
    }

    private static async Task<NumberSeriesDto> GetAsync(HttpClient client, string type) =>
        (await client.GetFromJsonAsync<List<NumberSeriesDto>>(Uri("/api/settings/numbering")))!.Single(s => s.Type == type);

    private static async Task<NumberSeriesDto> SaveAsync(HttpClient client, string type, SaveNumberSeriesRequest request)
    {
        using var response = await client.PutAsJsonAsync(Uri($"/api/settings/numbering/{type}"), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<NumberSeriesDto>())!;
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
