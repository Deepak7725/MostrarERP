using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application;
using Mostrar.Application.Auth;
using Mostrar.Application.Paging;
using Mostrar.Application.Settings;
using Mostrar.Application.SystemAdmin;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.SystemAdmin;

/// <summary>
/// Task 0.12 "Done when": the Super Admin sees edits made by the Owner in the audit log; turning a module off hides it
/// from the menu. Also the error log and system info. Every test runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class SystemScreensTests(DatabasesFixture databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Super_admin_sees_the_owners_edits_with_old_and_new_values(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var code = $"A{Random.Shared.Next(1000, 9999)}";
        var request = new SaveBranchRequest("Thrissur", code, new AddressDto(null, null, "Thrissur", "680001"), "32", null, null, true, null);
        var branch = await ReadAsync<BranchDto>(await owner.PostAsJsonAsync(Uri("/api/settings/branches"), request));
        await ReadAsync<BranchDto>(await owner.PutAsJsonAsync(Uri($"/api/settings/branches/{branch.Id}"), request with { Name = "Thrissur Shop", Phone = "9847012345", Version = branch.Version }));

        // Client users never reach the System pages, the Owner included.
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync(Uri("/api/system/audit"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync(Uri("/api/system/info"))).StatusCode);

        using var support = await SignInAsync(api, company.SuperAdmin);
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(5.5)).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        var page = (await support.GetFromJsonAsync<PagedResult<AuditRowDto>>(
            Uri($"/api/system/audit?companyId={company.CompanyId}&module=Company%20%26%20branches&recordType=Branch&recordId={branch.Id}&from={today}&to={today}")))!;
        Assert.Equal(2, page.Total);
        var edit = page.Items[0];
        Assert.Equal(("Updated", "Test Owner", "Branch", "Company & branches"), (edit.Action, edit.UserName, edit.RecordTypeName, edit.Module));
        Assert.Contains("Name", edit.Fields);
        Assert.Equal("Created", page.Items[1].Action);

        var detail = (await support.GetFromJsonAsync<AuditDetailDto>(Uri($"/api/system/audit/{edit.Id}")))!;
        var name = detail.Changes.Single(c => c.Field == "Name");
        Assert.Equal(("Thrissur", "Thrissur Shop"), (name.Old, name.New));
        var phone = detail.Changes.Single(c => c.Field == "Phone");
        Assert.Equal((null, "9847012345"), (phone.Old, phone.New));

        // Filters: by person, action and a search inside the values; other companies' rows are left out.
        var byOwner = (await support.GetFromJsonAsync<PagedResult<AuditRowDto>>(Uri($"/api/system/audit?companyId={company.CompanyId}&userId={company.Owner.Id}&action=updated&search=thrissur%20shop")))!;
        Assert.Equal([edit.Id], byOwner.Items.Select(i => i.Id));
        Assert.All((await support.GetFromJsonAsync<PagedResult<AuditRowDto>>(Uri($"/api/system/audit?companyId={company.CompanyId}&pageSize=200")))!.Items,
            i => Assert.Equal(company.CompanyId, i.CompanyId));

        Assert.Equal(HttpStatusCode.BadRequest, (await support.GetAsync(Uri("/api/system/audit?from=2026-11-20&to=2026-11-19"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await support.GetAsync(Uri("/api/system/audit?sort=changes"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await support.GetAsync(Uri("/api/system/audit/999999999"))).StatusCode);

        var options = (await support.GetFromJsonAsync<AuditOptionsDto>(Uri("/api/system/audit/options")))!;
        Assert.Contains(options.Companies, c => c.Id == company.CompanyId);
        Assert.Contains(options.Users, u => u.Id == company.SuperAdmin.Id && u.IsSuperAdmin);
    }

    /// <summary>Task 5.8: the Owner's own audit log (Settings → Audit log), held to their company.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Owner_sees_only_their_companys_audit_log_with_our_team_unnamed(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        var other = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);

        using var owner = await SignInAsync(api, company.Owner);
        var request = new SaveBranchRequest("Thrissur", $"A{Random.Shared.Next(1000, 9999)}", new AddressDto(null, null, "Thrissur", "680001"), "32", null, null, true, null);
        var branch = await ReadAsync<BranchDto>(await owner.PostAsJsonAsync(Uri("/api/settings/branches"), request));
        await ReadAsync<BranchDto>(await owner.PutAsJsonAsync(Uri($"/api/settings/branches/{branch.Id}"), request with { Name = "Thrissur Shop", Version = branch.Version }));

        using (var support = await SignInAsync(api, company.SuperAdmin))
        {
            await ReadAsync<ModuleSwitchDto>(await support.PutAsJsonAsync(Uri($"/api/system/modules/{Modules.Inventory}?companyId={company.CompanyId}"), new SetModuleSwitchRequest(false)));
        }

        using (var otherOwner = await SignInAsync(api, other.Owner))
        {
            await ReadAsync<BranchDto>(await otherOwner.PostAsJsonAsync(Uri("/api/settings/branches"), request with { Code = $"B{Random.Shared.Next(1000, 9999)}" }));
        }

        // Only this company's rows, even when another company is asked for.
        var all = (await owner.GetFromJsonAsync<PagedResult<AuditRowDto>>(Uri($"/api/audit?companyId={other.CompanyId}&pageSize=200")))!;
        Assert.NotEmpty(all.Items);
        Assert.All(all.Items, i => Assert.Equal(company.CompanyId, i.CompanyId));
        Assert.All(all.Items, i => Assert.Null(i.CompanyName));

        var edit = (await owner.GetFromJsonAsync<PagedResult<AuditRowDto>>(Uri($"/api/audit?recordType=Branch&recordId={branch.Id}&action=updated")))!.Items.Single();
        Assert.Equal("Test Owner", edit.UserName);
        var name = (await owner.GetFromJsonAsync<AuditDetailDto>(Uri($"/api/audit/{edit.Id}")))!.Changes.Single(c => c.Field == "Name");
        Assert.Equal(("Thrissur", "Thrissur Shop"), (name.Old, name.New));

        // Our team's change shows, without a name; Super Admins are not in the person list.
        Assert.Equal("Support team", (await owner.GetFromJsonAsync<PagedResult<AuditRowDto>>(Uri("/api/audit?module=Feature%20switches")))!.Items.Single().UserName);
        var options = (await owner.GetFromJsonAsync<AuditOptionsDto>(Uri("/api/audit/options")))!;
        Assert.Empty(options.Companies);
        Assert.All(options.Users, u => Assert.Equal(company.CompanyId, u.CompanyId));
        Assert.DoesNotContain(options.Users, u => u.Id == company.SuperAdmin.Id);

        // Another company's entry is not found; the Excel export works.
        using var support2 = await SignInAsync(api, other.SuperAdmin);
        var foreign = (await support2.GetFromJsonAsync<PagedResult<AuditRowDto>>(Uri($"/api/system/audit?companyId={other.CompanyId}")))!.Items[0];
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(Uri($"/api/audit/{foreign.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri("/api/audit/export?columns=occurredAt,user"))).StatusCode);

        // Accounts starts without the row; the Super Admin uses System → Audit log instead.
        using var accounts = await SignInAsync(api, company.Accounts);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.GetAsync(Uri("/api/audit"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_switched_off_module_leaves_everyones_menu_the_owners_too(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var support = await SignInAsync(api, company.SuperAdmin);

        // Everything starts on.
        var modules = (await support.GetFromJsonAsync<List<ModuleSwitchDto>>(Uri($"/api/system/modules?companyId={company.CompanyId}")))!;
        Assert.Equal(Modules.All.Select(m => m.Key), modules.Select(m => m.Key));
        Assert.All(modules, m => Assert.True(m.IsOn));

        var off = await ReadAsync<ModuleSwitchDto>(await support.PutAsJsonAsync(Uri($"/api/system/modules/{Modules.Inventory}?companyId={company.CompanyId}"), new SetModuleSwitchRequest(false)));
        Assert.False(off.IsOn);
        Assert.Equal("Test support", off.ChangedBy);

        using (var owner = await SignInAsync(api, company.Owner))
        {
            var permissions = await owner.GetFromJsonAsync<JsonElement>(Uri("/api/auth/permissions"));
            var screens = permissions.GetProperty("screens");
            Assert.False(screens.TryGetProperty(Permissions.Materials, out _));
            Assert.False(screens.TryGetProperty(Permissions.PurchaseOrders, out _));
            Assert.True(screens.TryGetProperty(Permissions.Quotations, out _));
            Assert.Contains(Permissions.GoodsReceipts, permissions.GetProperty("offScreens").EnumerateArray().Select(e => e.GetString()));
        }

        using (var accounts = await SignInAsync(api, company.Accounts))
        {
            var screens = (await accounts.GetFromJsonAsync<JsonElement>(Uri("/api/auth/permissions"))).GetProperty("screens");
            Assert.False(screens.TryGetProperty(Permissions.Materials, out _));
            Assert.True(screens.TryGetProperty(Permissions.Invoices, out _));
        }

        // The change is in the company's audit log, made by the Super Admin.
        var audit = (await support.GetFromJsonAsync<PagedResult<AuditRowDto>>(Uri($"/api/system/audit?companyId={company.CompanyId}&module=Feature%20switches")))!;
        Assert.Equal(company.SuperAdmin.Id, Assert.Single(audit.Items).UserId);

        await ReadAsync<ModuleSwitchDto>(await support.PutAsJsonAsync(Uri($"/api/system/modules/{Modules.Inventory}?companyId={company.CompanyId}"), new SetModuleSwitchRequest(true)));
        using (var owner = await SignInAsync(api, company.Owner))
        {
            var permissions = await owner.GetFromJsonAsync<JsonElement>(Uri("/api/auth/permissions"));
            Assert.True(permissions.GetProperty("screens").TryGetProperty(Permissions.Materials, out _));
            Assert.Empty(permissions.GetProperty("offScreens").EnumerateArray());
        }

        Assert.Equal(HttpStatusCode.NotFound, (await support.PutAsJsonAsync(Uri($"/api/system/modules/quotations?companyId={company.CompanyId}"), new SetModuleSwitchRequest(false))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await support.GetAsync(Uri("/api/system/modules?companyId=999999999"))).StatusCode);
        using var ownerAgain = await SignInAsync(api, company.Owner);
        Assert.Equal(HttpStatusCode.Forbidden, (await ownerAgain.PutAsJsonAsync(Uri($"/api/system/modules/{Modules.Inventory}"), new SetModuleSwitchRequest(false))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Unexpected_errors_are_saved_with_user_and_request(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var marker = Guid.NewGuid().ToString("N");
        using (var failed = await owner.GetAsync(Uri($"/api/test-only/boom?marker={marker}")))
        {
            Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
            Assert.DoesNotContain(marker, await failed.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        // Expected refusals (403) are not errors.
        await owner.GetAsync(Uri("/api/system/info"));

        using var support = await SignInAsync(api, company.SuperAdmin);
        var page = (await support.GetFromJsonAsync<PagedResult<ErrorRowDto>>(Uri($"/api/system/errors?search={marker}")))!;
        var error = Assert.Single(page.Items);
        Assert.Equal(("GET", 500, "System.InvalidOperationException", "Test Owner"), (error.Method, error.StatusCode, error.ErrorType, error.UserName));
        Assert.StartsWith("/api/test-only/boom?marker=", error.Path, StringComparison.Ordinal);
        Assert.Equal(company.CompanyId, error.CompanyId);
        Assert.False(string.IsNullOrEmpty(error.TraceId));

        var detail = (await support.GetFromJsonAsync<ErrorDetailDto>(Uri($"/api/system/errors/{error.Id}")))!;
        Assert.Contains("TestOnlyController", detail.Details, StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync(Uri("/api/system/errors"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task System_info_shows_the_database_and_its_last_update(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var support = await SignInAsync(api, company.SuperAdmin);

        var info = (await support.GetFromJsonAsync<SystemInfoDto>(Uri("/api/system/info")))!;
        Assert.Equal(provider == DatabaseProvider.SqlServer ? "SQL Server" : "PostgreSQL", info.DatabaseType);
        Assert.False(string.IsNullOrEmpty(info.DatabaseVersion));
        Assert.EndsWith("_MoneyOnceInvoicesFrozen", info.LastMigration, StringComparison.Ordinal); // the newest migration (update with each new one)
        Assert.Empty(info.PendingMigrations);
        Assert.True(info.Companies >= 1);
        Assert.InRange(info.ServerTimeUtc, DateTime.UtcNow.AddMinutes(-5), DateTime.UtcNow.AddMinutes(5));
    }

    // ---- helpers ----

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        using (response)
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<T>())!;
        }
    }

    private async Task<WebApplicationFactory<Program>> StartApiAsync(DatabaseProvider provider)
    {
        var settings = await databases.GetAsync(provider);
        return new TestApiFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:Provider", settings.Provider.ToString());
            builder.UseSetting("Database:ConnectionString", settings.ConnectionString);
            builder.UseSetting("Auth:SignInPerMinute", "1000");
            builder.ConfigureTestServices(services => services.AddControllers().AddApplicationPart(typeof(TestOnlyController).Assembly));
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
