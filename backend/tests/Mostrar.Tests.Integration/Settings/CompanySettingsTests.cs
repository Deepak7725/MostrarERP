using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Mostrar.Application.Auth;
using Mostrar.Application.Paging;
using Mostrar.Application.Settings;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Settings;

/// <summary>
/// Task 0.7 "Done when": the Owner can edit the company and logo and add a branch (no financial years, decided
/// 18 Nov 2026). Every test runs on SQL Server and on PostgreSQL.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class CompanySettingsTests(DatabasesFixture databases)
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];

    private static UpdateCompanyProfileRequest Profile(int version, string? pan = "ABCDE1234F") => new(
        "Mostrar Pack", "Mostrar Pack Private Limited", "33", "33ABCDE1234F1Z7", pan,
        new AddressDto("12, Madukkarai Road", null, "Coimbatore", "641105"),
        "0422 2345678", "hello@mostrarpack.com", "https://www.mostrarpack.com", version);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Owner_edits_the_company_profile(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var before = (await owner.GetFromJsonAsync<CompanyProfileDto>(Uri("/api/settings/company")))!;
        using var saved = await owner.PutAsJsonAsync(Uri("/api/settings/company"), Profile(before.Version));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var after = (await saved.Content.ReadFromJsonAsync<CompanyProfileDto>())!;
        Assert.Equal("33ABCDE1234F1Z7", after.Gstin);
        Assert.Equal("641105", after.Address.PinCode);
        Assert.Equal(before.Version + 1, after.Version);

        // Someone else saved first: refused.
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(Uri("/api/settings/company"), Profile(before.Version))).StatusCode);

        // PAN must match the GSTIN; the error sits beside the field.
        using var badPan = await owner.PutAsJsonAsync(Uri("/api/settings/company"), Profile(after.Version, pan: "ZZZZZ9999Z"));
        Assert.Contains("pan", (await badPan.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);

        // Salesperson has no company settings at all.
        using var sales = await SignInAsync(api, company.Salesperson);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/company"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Logo_upload_replace_and_remove(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var profile = await UploadAsync(owner, "logo", "logo.png", Png);
        Assert.Equal("logo.png", profile!.Logo!.FileName);
        Assert.Null(profile.Signature);
        using (var image = await owner.GetAsync(Uri("/api/settings/company/images/logo")))
        {
            Assert.Equal("image/png", image.Content.Headers.ContentType!.MediaType);
            Assert.Equal(Png, await image.Content.ReadAsByteArrayAsync());
        }

        // A text file renamed to .png, and a file over 1 MB, are refused.
        Assert.Equal(HttpStatusCode.BadRequest, (await UploadRawAsync(owner, "logo", "fake.png", "hello"u8.ToArray())).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await UploadRawAsync(owner, "logo", "big.png", [.. Png, .. new byte[1024 * 1024]])).StatusCode);

        using var removed = await owner.DeleteAsync(Uri("/api/settings/company/images/logo"));
        Assert.Null((await removed.Content.ReadFromJsonAsync<CompanyProfileDto>())!.Logo);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(Uri("/api/settings/company/images/logo"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task One_bank_account_is_always_the_printed_one(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var hdfc = await AddAccountAsync(owner, "HDFC Bank", "50100123456789", "HDFC0001234");
        var sbi = await AddAccountAsync(owner, "State Bank of India", "30123456789", "SBIN0005678");
        Assert.True(hdfc.IsPrintDefault);
        Assert.False(sbi.IsPrintDefault);

        using var marked = await owner.PostAsync(Uri($"/api/settings/company/bank-accounts/{sbi.Id}/print-default"), null);
        var list = (await marked.Content.ReadFromJsonAsync<List<BankAccountDto>>())!;
        Assert.Equal([sbi.Id], list.Where(a => a.IsPrintDefault).Select(a => a.Id));

        // Removing the printed account passes the mark on.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/settings/company/bank-accounts/{sbi.Id}"))).StatusCode);
        var remaining = (await owner.GetFromJsonAsync<List<BankAccountDto>>(Uri("/api/settings/company/bank-accounts")))!;
        Assert.True(Assert.Single(remaining).IsPrintDefault);

        // Bad IFSC is a field error.
        using var bad = await owner.PostAsJsonAsync(Uri("/api/settings/company/bank-accounts"), new SaveBankAccountRequest("X", "123", "HDFC1234", null, null, null));
        var errors = (await bad.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys;
        Assert.Contains("ifsc", errors);
        Assert.Contains("accountNumber", errors);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Owner_adds_a_branch_and_the_last_active_branch_stays_on(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var thrissur = new SaveBranchRequest("Thrissur", "tcr", new AddressDto(null, null, "Thrissur", "680001"), "32", null, null, true, null);
        using var created = await owner.PostAsJsonAsync(Uri("/api/settings/branches"), thrissur);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var branch = (await created.Content.ReadFromJsonAsync<BranchDto>())!;
        Assert.Equal("TCR", branch.Code);

        // Codes are unique; a GSTIN must match the branch's state.
        using var duplicate = await owner.PostAsJsonAsync(Uri("/api/settings/branches"), thrissur with { Name = "Thrissur 2" });
        Assert.Contains("code", (await duplicate.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        using var wrongState = await owner.PostAsJsonAsync(Uri("/api/settings/branches"), thrissur with { Code = "TCR2", Gstin = "33ABCDE1234F1Z7" });
        Assert.Contains("gstin", (await wrongState.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);

        // Searching and sorting happen on the server.
        var page = (await owner.GetFromJsonAsync<PagedResult<BranchDto>>(Uri("/api/settings/branches?search=thris&sort=-name")))!;
        Assert.Equal(["Thrissur"], page.Items.Select(b => b.Name));

        // Switch Thrissur off: fine. Then the head office, now the only active branch, cannot be switched off.
        using var off = await owner.PutAsJsonAsync(Uri($"/api/settings/branches/{branch.Id}"), thrissur with { IsActive = false, Version = branch.Version });
        Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        var all = (await owner.GetFromJsonAsync<PagedResult<BranchDto>>(Uri("/api/settings/branches")))!;
        var headOffice = all.Items.Single(b => b.IsActive);
        var lastOff = new SaveBranchRequest(headOffice.Name, headOffice.Code, headOffice.Address, headOffice.StateCode, null, null, false, headOffice.Version);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PutAsJsonAsync(Uri($"/api/settings/branches/{headOffice.Id}"), lastOff)).StatusCode);

        // Accounts may not add branches.
        using var accounts = await SignInAsync(api, company.Accounts);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri("/api/settings/branches"), thrissur with { Code = "TCR3" })).StatusCode);
    }

    // ---- helpers ----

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

    private static async Task<CompanyProfileDto?> UploadAsync(HttpClient client, string kind, string name, byte[] data)
    {
        using var response = await UploadRawAsync(client, kind, name, data);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<CompanyProfileDto>();
    }

    private static async Task<HttpResponseMessage> UploadRawAsync(HttpClient client, string kind, string name, byte[] data)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(data);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "file", name);
        return await client.PutAsync(Uri($"/api/settings/company/images/{kind}"), form);
    }

    private static async Task<BankAccountDto> AddAccountAsync(HttpClient client, string bank, string number, string ifsc)
    {
        using var response = await client.PostAsJsonAsync(Uri("/api/settings/company/bank-accounts"), new SaveBankAccountRequest(bank, number, ifsc, "Coimbatore", "mostrar@hdfcbank", null));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BankAccountDto>())!;
    }

    private static Uri Uri(string path) => new(path, UriKind.Relative);
}
