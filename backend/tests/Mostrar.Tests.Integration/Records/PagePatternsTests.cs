using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application;
using Mostrar.Application.Auth;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Organisation;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Records;

/// <summary>
/// Task 1.1 "Done when": export downloads a correct .xlsx; files upload and download with permission checks.
/// Also the Activity timeline and the top-bar search. Every test runs on both databases.
/// No module registers a record type yet, so the tests add one: branches, guarded by the Leads screen
/// (Salesperson: view + edit; Accounts: view only; Super Admin: no business data).
/// </summary>
[Collection(DatabasesGroup.Name)]
public class PagePatternsTests(DatabasesFixture databases)
{
    private static readonly byte[] PngHead = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D];

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Files_upload_and_download_with_permission_checks(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        var branchId = await BranchIdAsync(provider, company.CompanyId);
        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var accounts = await SignInAsync(api, company.Accounts);
        using var support = await SignInAsync(api, company.SuperAdmin);
        var path = $"/api/records/test-branch/{branchId}/attachments";

        // An empty record starts with no files and tells the panel the rules.
        var list = (await sales.GetFromJsonAsync<AttachmentListDto>(Uri(path)))!;
        Assert.Empty(list.Items);
        Assert.True(list.CanUpload);
        Assert.Equal(10, list.MaxSizeMb);
        Assert.Contains(".pdf", list.AllowedTypes);

        // Upload a PDF; the type comes from the bytes, the name is cleaned of folders.
        var pdf = "%PDF-1.7 test file"u8.ToArray();
        var uploaded = await UploadAsync(sales, path, pdf, @"C:\scans\Shop drawing.pdf");
        Assert.Equal("Shop drawing.pdf", uploaded.FileName);
        Assert.Equal("application/pdf", uploaded.ContentType);
        Assert.Equal(pdf.Length, uploaded.SizeBytes);
        Assert.Equal(company.Salesperson.FullName, uploaded.UploadedBy);

        // Task 5.6: the file sits in a readable folder named after its record, under its own (cleaned) name.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            var key = await db.Attachments.IgnoreQueryFilters().Where(a => a.Id == uploaded.Id).Select(a => a.StorageKey).SingleAsync();
            Assert.Matches($@"^attachments/test-branch/test-branch-{branchId}/Shop-drawing-[0-9a-f]{{12}}\.pdf$", key);
        }

        // Task F.50: opened in the page, the browser keeps it but asks each time: 304 with no bytes while the user may see it, else refused.
        var content = Uri($"/api/attachments/{uploaded.Id}/content");
        using (var opened = await sales.GetAsync(content))
        {
            Assert.True(opened.Headers.CacheControl is { Private: true, NoCache: true });
            using var again = new HttpRequestMessage(HttpMethod.Get, content);
            again.Headers.IfNoneMatch.Add(opened.Headers.ETag!);
            Assert.Equal(HttpStatusCode.NotModified, (await sales.SendAsync(again)).StatusCode);
            using var noCompany = new HttpRequestMessage(HttpMethod.Get, content);
            noCompany.Headers.IfNoneMatch.Add(opened.Headers.ETag!);
            Assert.Equal(HttpStatusCode.NotFound, (await support.SendAsync(noCompany)).StatusCode);
        }

        // Download gives the same bytes; "download=true" saves it under its name.
        using (var download = await accounts.GetAsync(Uri($"/api/attachments/{uploaded.Id}/content?download=true")))
        {
            Assert.Equal(HttpStatusCode.OK, download.StatusCode);
            Assert.Equal(pdf, await download.Content.ReadAsByteArrayAsync());
            Assert.Equal("application/pdf", download.Content.Headers.ContentType!.MediaType);
            Assert.Equal("Shop drawing.pdf", download.Content.Headers.ContentDisposition!.FileNameStar ?? download.Content.Headers.ContentDisposition.FileName);
        }

        // A photo named .pdf is stored as what it really is; a text file named .pdf is refused.
        var photo = await UploadAsync(sales, path, [.. PngHead, 1, 2, 3], "photo.pdf");
        Assert.Equal("image/png", photo.ContentType);
        using (var fake = await PostFileAsync(sales, path, "just text"u8.ToArray(), "notes.pdf"))
        {
            Assert.Equal(HttpStatusCode.BadRequest, fake.StatusCode);
            Assert.Contains("file", (await fake.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        }

        // View-only: may list and download, may not upload or remove someone else's file.
        var seen = (await accounts.GetFromJsonAsync<AttachmentListDto>(Uri(path)))!;
        Assert.False(seen.CanUpload);
        Assert.Equal(2, seen.Items.Count);
        Assert.All(seen.Items, i => Assert.False(i.CanDelete));
        using (var refused = await PostFileAsync(accounts, path, pdf, "a.pdf"))
        {
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        }

        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.DeleteAsync(Uri($"/api/attachments/{uploaded.Id}"))).StatusCode);

        // Our support team sees no business files; unknown types and other companies' records are not found.
        Assert.Equal(HttpStatusCode.Forbidden, (await support.GetAsync(Uri(path))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await support.GetAsync(Uri($"/api/attachments/{uploaded.Id}/content"))).StatusCode); // no company = no rows
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/records/nothing/{branchId}/attachments"))).StatusCode);
        var other = await TestCompany.CreateAsync(databases, provider);
        using (var stranger = await SignInAsync(api, other.Salesperson))
        {
            Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync(Uri(path))).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync(Uri($"/api/attachments/{uploaded.Id}/content"))).StatusCode);
        }

        // The uploader removes it: hidden from the list, no longer downloadable, kept in the audit log.
        Assert.Equal(HttpStatusCode.NoContent, (await sales.DeleteAsync(Uri($"/api/attachments/{uploaded.Id}"))).StatusCode);
        Assert.Single((await sales.GetFromJsonAsync<AttachmentListDto>(Uri(path)))!.Items);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/attachments/{uploaded.Id}/content"))).StatusCode);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityType == "Attachment" && a.EntityId == uploaded.Id.ToString(System.Globalization.CultureInfo.InvariantCulture) && a.Action == Domain.Platform.AuditAction.Deleted));
        }

        // The Owner's size limit applies.
        using var owner = await SignInAsync(api, company.Owner);
        var rules = (await owner.GetFromJsonAsync<WorkflowRulesDto>(Uri("/api/settings/workflow/rules")))!;
        using (await owner.PutAsJsonAsync(Uri("/api/settings/workflow/rules"), rules with { MaxAttachmentMb = 1 }))
        {
        }

        using var big = await PostFileAsync(sales, path, [.. "%PDF-"u8.ToArray(), .. new byte[(1024 * 1024) + 10]], "big.pdf");
        Assert.Equal(HttpStatusCode.BadRequest, big.StatusCode);
        Assert.Contains("1 MB", (await big.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors["file"][0], StringComparison.Ordinal);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Activity_keeps_notes_and_file_events_newest_first(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        var branchId = await BranchIdAsync(provider, company.CompanyId);
        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var accounts = await SignInAsync(api, company.Accounts);
        var path = $"/api/records/test-branch/{branchId}/activity";

        await UploadAsync(sales, $"/api/records/test-branch/{branchId}/attachments", "%PDF-1"u8.ToArray(), "drawing.pdf");
        using (var added = await sales.PostAsJsonAsync(Uri(path), new AddActivityRequest("Call", "Called Mr Raju; wants a visit on Monday.")))
        {
            Assert.Equal(HttpStatusCode.OK, added.StatusCode);
        }

        var page = (await accounts.GetFromJsonAsync<ActivityPageDto>(Uri(path)))!;
        Assert.False(page.CanAdd);
        Assert.Equal(2, page.Total);
        Assert.Equal(("Call", "Called Mr Raju; wants a visit on Monday."), (page.Items[0].Kind, page.Items[0].Text));
        Assert.Equal(("FileAdded", "drawing.pdf"), (page.Items[1].Kind, page.Items[1].Text));
        Assert.Equal(company.Salesperson.FullName, page.Items[0].By);
        Assert.Single((await accounts.GetFromJsonAsync<ActivityPageDto>(Uri(path + "?take=1")))!.Items);

        // Only typed kinds, never empty; view-only people cannot add.
        using (var bad = await sales.PostAsJsonAsync(Uri(path), new AddActivityRequest("StatusChange", "")))
        {
            var errors = (await bad.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors;
            Assert.Contains("kind", errors.Keys);
            Assert.Contains("text", errors.Keys);
        }

        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri(path), new AddActivityRequest("Note", "Hi"))).StatusCode);

        // Notes are fixed once saved: there is no edit or delete endpoint.
        Assert.Equal(HttpStatusCode.MethodNotAllowed, (await sales.DeleteAsync(Uri(path))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Users_and_audit_log_export_correct_xlsx_files(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        // All matching rows (every page), in the list's sort, with the columns asked for, in that order.
        using (var response = await owner.GetAsync(Uri("/api/settings/users/export?sort=-fullName&pageSize=1&columns=fullName,roles,status")))
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", response.Content.Headers.ContentType!.MediaType);
            Assert.StartsWith("Users ", response.Content.Headers.ContentDisposition!.FileNameStar ?? response.Content.Headers.ContentDisposition.FileName, StringComparison.Ordinal);
            using var book = new XLWorkbook(await response.Content.ReadAsStreamAsync());
            var sheet = book.Worksheet(1);
            Assert.Equal(["Name", "Roles", "Status"], sheet.Row(1).CellsUsed().Select(c => c.GetString()));
            var names = sheet.Column(1).CellsUsed().Skip(1).Select(c => c.GetString()).ToList();
            Assert.Equal(
                [company.Accounts.FullName, company.Owner.FullName, company.SalesAndAccounts.FullName, company.Salesperson.FullName],
                names.Order(StringComparer.Ordinal));
            Assert.Equal(names.OrderDescending(StringComparer.OrdinalIgnoreCase), names);
            Assert.Contains(sheet.Column(2).CellsUsed().Select(c => c.GetString()), r => r == "Accounts, Salesperson");
            Assert.All(sheet.Column(3).CellsUsed().Skip(1), c => Assert.Equal("Active", c.GetString()));
        }

        // Filters apply; unknown columns are refused; only people with the Export right may export.
        using (var response = await owner.GetAsync(Uri($"/api/settings/users/export?roleId={company.SalespersonRoleId}")))
        {
            using var book = new XLWorkbook(await response.Content.ReadAsStreamAsync());
            Assert.Equal(3, book.Worksheet(1).RowsUsed().Count()); // header + Salesperson + Sales-and-accounts
            Assert.Equal(7, book.Worksheet(1).Row(1).CellsUsed().Count()); // no columns named = all columns
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await owner.GetAsync(Uri("/api/settings/users/export?columns=password"))).StatusCode);
        using (var sales = await SignInAsync(api, company.Salesperson))
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/users/export"))).StatusCode);
        }

        // The audit log export is for our support team only.
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync(Uri("/api/system/audit/export"))).StatusCode);
        using var support = await SignInAsync(api, company.SuperAdmin);
        using (var response = await support.GetAsync(Uri($"/api/system/audit/export?companyId={company.CompanyId}&recordType=Role&columns=occurredAt,recordType,action")))
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            using var book = new XLWorkbook(await response.Content.ReadAsStreamAsync());
            var sheet = book.Worksheet(1);
            Assert.Equal(["When", "Record", "Action"], sheet.Row(1).CellsUsed().Select(c => c.GetString()));
            Assert.Equal(3, sheet.RowsUsed().Count() - 1); // the three starting roles of this company
            Assert.All(sheet.Column(2).CellsUsed().Skip(1), c => Assert.Equal("Role", c.GetString()));
            Assert.Equal(XLDataType.DateTime, sheet.Cell(2, 1).DataType);
        }
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Top_bar_search_groups_hits_and_skips_empty_groups(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);

        Assert.Empty((await sales.GetFromJsonAsync<List<SearchGroupDto>>(Uri("/api/search?q=H")))!);
        var groups = (await sales.GetFromJsonAsync<List<SearchGroupDto>>(Uri("/api/search?q=Head")))!;
        var group = Assert.Single(groups);
        Assert.Equal("Branches", group.Group);
        Assert.Equal("Head office", Assert.Single(group.Hits).Title);
        Assert.Empty((await sales.GetFromJsonAsync<List<SearchGroupDto>>(Uri("/api/search?q=zzzz")))!);
    }

    private static async Task<AttachmentDto> UploadAsync(HttpClient client, string path, byte[] bytes, string fileName)
    {
        using var response = await PostFileAsync(client, path, bytes, fileName);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AttachmentDto>())!;
    }

    private static async Task<HttpResponseMessage> PostFileAsync(HttpClient client, string path, byte[] bytes, string fileName)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "file", fileName);
        return await client.PostAsync(Uri(path), form);
    }

    private async Task<long> BranchIdAsync(DatabaseProvider provider, long companyId)
    {
        await using var db = await databases.CreateContextAsync(provider);
        return await db.Branches.IgnoreQueryFilters().Where(b => b.CompanyId == companyId).Select(b => b.Id).SingleAsync();
    }

    private async Task<WebApplicationFactory<Program>> StartApiAsync(DatabaseProvider provider)
    {
        var settings = await databases.GetAsync(provider);
        return new TestApiFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:Provider", settings.Provider.ToString());
            builder.UseSetting("Database:ConnectionString", settings.ConnectionString);
            builder.UseSetting("Auth:SignInPerMinute", "1000");
            builder.ConfigureTestServices(services =>
            {
                services.AddScoped<IRecordType, TestBranchRecord>();
                services.AddScoped<IGlobalSearchProvider, TestBranchSearch>();
                services.AddScoped<IGlobalSearchProvider, EmptySearch>();
            });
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

    /// <summary>Branches as a stand-in record type (company filter applies, so other companies' branches are unseen).</summary>
    private sealed class TestBranchRecord(AppDbContext db) : IRecordType
    {
        public string Key => "test-branch";

        public string ScreenKey => Permissions.Leads;

        public Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken) => db.Branches.AnyAsync(b => b.Id == id, cancellationToken);
    }

    private sealed class TestBranchSearch(AppDbContext db) : IGlobalSearchProvider
    {
        public string Group => "Branches";

        public int Order => 1;

        public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken) =>
            await db.Branches.Where(b => b.Name.StartsWith(term)).Take(take)
                .Select(b => new SearchHitDto(b.Name, b.Code, "/settings/branches")).ToListAsync(cancellationToken);
    }

    private sealed class EmptySearch : IGlobalSearchProvider
    {
        public string Group => "Nothing";

        public int Order => 2;

        public Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<SearchHitDto>>([]);
    }
}
