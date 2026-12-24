using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Mostrar.Application;
using Mostrar.Application.Auth;
using Mostrar.Application.Authorization;
using Mostrar.Application.Paging;
using Mostrar.Application.Settings;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Settings;

/// <summary>
/// Task 0.8 "Done when": the Owner creates a Salesperson user, edits a permission and the change applies at that
/// user's next request; the last active Owner cannot be switched off. Plus the rules decided 18 Nov 2026.
/// Every test runs on SQL Server and on PostgreSQL.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class UsersRolesTests(DatabasesFixture databases)
{
    private const string Temporary = "Welcome2026";

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Owner_adds_a_salesperson_and_a_permission_change_applies_at_the_next_request(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner.Email, TestCompany.Password);
        var options = (await owner.GetFromJsonAsync<UserFormOptionsDto>(Uri("/api/settings/users/options")))!;
        var headOffice = options.Branches.Single();

        // Add a salesperson with a temporary password: they must change it at first sign-in.
        var newUser = new SaveUserRequest("Priya Raman", "Priya@Example.com", "+91 98470 12345", [company.SalespersonRoleId], headOffice.Id, null, true, Temporary, null);
        using var created = await owner.PostAsJsonAsync(Uri("/api/settings/users"), newUser);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var priya = (await created.Content.ReadFromJsonAsync<UserDto>())!;
        Assert.Equal("priya@example.com", priya.Email);
        Assert.Equal("9847012345", priya.Mobile);
        Assert.True(priya.MustChangePassword);
        using var priyaClient = await SignInAsync(api, "9847012345", Temporary);

        // Email and mobile are sign-in names: unique.
        using var duplicate = await owner.PostAsJsonAsync(Uri("/api/settings/users"), newUser with { Mobile = "9847099999" });
        Assert.Contains("email", (await duplicate.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);

        // The list searches, filters by role and shows the role names.
        var list = (await owner.GetFromJsonAsync<PagedResult<UserListItemDto>>(Uri($"/api/settings/users?search=priya&roleId={company.SalespersonRoleId}")))!;
        Assert.Equal(["Salesperson"], list.Items.Single().Roles);

        // The Salesperson role gets "view company settings": the existing salesperson sees it at their next request.
        using var sales = await SignInAsync(api, company.Salesperson.Email, TestCompany.Password);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/company"))).StatusCode);
        var role = (await owner.GetFromJsonAsync<RoleDto>(Uri($"/api/settings/roles/{company.SalespersonRoleId}")))!;
        Assert.True(role.CanEdit);
        var grants = role.Grants.Append(new RoleGrantDto(Permissions.SettingsCompany, ["view"], "All")).ToList();
        using var saved = await owner.PutAsJsonAsync(Uri($"/api/settings/roles/{role.Id}"), ToRequest(role) with { Grants = grants });
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await sales.GetAsync(Uri("/api/settings/company"))).StatusCode);

        // A second save with the old version is refused.
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(Uri($"/api/settings/roles/{role.Id}"), ToRequest(role))).StatusCode);

        // Salespeople cannot manage users.
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/users"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_last_active_owner_stays_on_and_switched_off_users_are_signed_out(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner.Email, TestCompany.Password);
        var me = (await owner.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{company.Owner.Id}")))!;
        var options = (await owner.GetFromJsonAsync<UserFormOptionsDto>(Uri("/api/settings/users/options")))!;
        var ownerRole = options.Roles.Single(r => r.IsFullAccess).Id;

        // Nobody switches themselves off; the only active Owner cannot drop the Owner role.
        var self = ToRequest(me);
        await AssertRuleAsync(await owner.PutAsJsonAsync(Uri($"/api/settings/users/{me.Id}"), self with { IsActive = false }), "switch yourself off");
        await AssertRuleAsync(await owner.PutAsJsonAsync(Uri($"/api/settings/users/{me.Id}"), self with { RoleIds = [company.SalespersonRoleId] }), "only active Owner");

        // Switching a user off signs them out at once: no rights, and the renewal cookie no longer works.
        using var accounts = await SignInAsync(api, company.Accounts.Email, TestCompany.Password);
        var accountsUser = (await owner.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{company.Accounts.Id}")))!;
        using var off = await owner.PutAsJsonAsync(Uri($"/api/settings/users/{accountsUser.Id}"), ToRequest(accountsUser) with { IsActive = false });
        Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        Assert.Empty((await accounts.GetFromJsonAsync<PermissionsView>(Uri("/api/auth/permissions")))!.Screens);
        Assert.Equal(HttpStatusCode.Unauthorized, (await accounts.PostAsync(Uri("/api/auth/refresh"), null)).StatusCode);

        // Switched-off users are hidden unless asked for.
        var visible = (await owner.GetFromJsonAsync<PagedResult<UserListItemDto>>(Uri("/api/settings/users")))!;
        Assert.DoesNotContain(visible.Items, u => u.Id == accountsUser.Id);
        var all = (await owner.GetFromJsonAsync<PagedResult<UserListItemDto>>(Uri("/api/settings/users?includeInactive=true")))!;
        Assert.Contains(all.Items, u => u.Id == accountsUser.Id && !u.IsActive);

        // With a second Owner, the first may step down.
        var second = new SaveUserRequest("Second Owner", "second-owner@example.com", NewMobile(), [ownerRole], me.DefaultBranchId!.Value, null, true, Temporary, null);
        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsJsonAsync(Uri("/api/settings/users"), second)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(Uri($"/api/settings/users/{me.Id}"), self with { RoleIds = [ownerRole, company.SalespersonRoleId] })).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Owner_resets_a_password_which_unlocks_and_signs_out(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner.Email, TestCompany.Password);
        using var sales = await SignInAsync(api, company.Salesperson.Email, TestCompany.Password);

        // Five wrong passwords lock the account.
        using var stranger = api.CreateClient();
        for (var i = 0; i < 5; i++)
        {
            using var wrong = await stranger.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(company.Salesperson.Email, "Wrong12345", false));
        }

        var locked = (await owner.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{company.Salesperson.Id}")))!;
        Assert.True(locked.IsLocked);

        // Weak temporary passwords are refused; nobody resets their own password here.
        using var weak = await owner.PostAsJsonAsync(Uri($"/api/settings/users/{company.Salesperson.Id}/reset-password"), new ResetPasswordRequest("short"));
        Assert.Contains("password", (await weak.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        await AssertRuleAsync(await owner.PostAsJsonAsync(Uri($"/api/settings/users/{company.Owner.Id}/reset-password"), new ResetPasswordRequest(Temporary)), "your own password");

        using var reset = await owner.PostAsJsonAsync(Uri($"/api/settings/users/{company.Salesperson.Id}/reset-password"), new ResetPasswordRequest(Temporary));
        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sales.PostAsync(Uri("/api/auth/refresh"), null)).StatusCode);

        var after = (await owner.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{company.Salesperson.Id}")))!;
        Assert.False(after.IsLocked);
        Assert.True(after.MustChangePassword);
        using var again = await SignInAsync(api, company.Salesperson.Email, Temporary);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_non_owner_who_manages_users_cannot_raise_rights(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner.Email, TestCompany.Password);
        var roles = (await owner.GetFromJsonAsync<IReadOnlyList<RoleListItemDto>>(Uri("/api/settings/roles")))!;
        var accountsRole = (await owner.GetFromJsonAsync<RoleDto>(Uri($"/api/settings/roles/{roles.Single(r => r.Name == Role.Accounts).Id}")))!;
        var ownerRole = roles.Single(r => r.IsFullAccess);

        // The Owner lets Accounts manage users and roles.
        var withUsers = accountsRole.Grants.Append(new RoleGrantDto(Permissions.SettingsUsers, ["view", "create", "edit", "delete"], "All")).ToList();
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(Uri($"/api/settings/roles/{accountsRole.Id}"), ToRequest(accountsRole) with { Grants = withUsers })).StatusCode);

        using var accounts = await SignInAsync(api, company.Accounts.Email, TestCompany.Password);

        // Their own role is read-only for them; the Owner role is read-only for everyone.
        var ownView = (await accounts.GetFromJsonAsync<RoleDto>(Uri($"/api/settings/roles/{accountsRole.Id}")))!;
        Assert.False(ownView.CanEdit);
        await AssertRuleAsync(await accounts.PutAsJsonAsync(Uri($"/api/settings/roles/{accountsRole.Id}"), ToRequest(ownView)), "role you have yourself");
        var ownerView = (await accounts.GetFromJsonAsync<RoleDto>(Uri($"/api/settings/roles/{ownerRole.Id}")))!;
        Assert.False(ownerView.CanEdit);
        Assert.Equal(Permissions.Screens.Count, ownerView.Grants.Count);

        // They may change Salesperson, but not give it rights they lack (company settings).
        var salesRole = (await accounts.GetFromJsonAsync<RoleDto>(Uri($"/api/settings/roles/{company.SalespersonRoleId}")))!;
        var more = salesRole.Grants.Append(new RoleGrantDto(Permissions.SettingsCompany, ["view"], "All")).ToList();
        await AssertRuleAsync(await accounts.PutAsJsonAsync(Uri($"/api/settings/roles/{salesRole.Id}"), ToRequest(salesRole) with { Grants = more }), "rights you don't have");
        Assert.Equal(HttpStatusCode.OK, (await accounts.PutAsJsonAsync(Uri($"/api/settings/roles/{salesRole.Id}"), ToRequest(salesRole) with { Description = "Sales team" })).StatusCode);

        // They cannot make an Owner, change an Owner, or reset an Owner's password.
        var options = (await accounts.GetFromJsonAsync<UserFormOptionsDto>(Uri("/api/settings/users/options")))!;
        var branch = options.Branches.Single().Id;
        var newOwner = new SaveUserRequest("Not Allowed", "not-allowed@example.com", NewMobile(), [ownerRole.Id], branch, null, true, Temporary, null);
        await AssertRuleAsync(await accounts.PostAsJsonAsync(Uri("/api/settings/users"), newOwner), "Owner role");
        await AssertRuleAsync(await accounts.PostAsync(Uri($"/api/settings/users/{company.Owner.Id}/reset-password"), JsonContent.Create(new ResetPasswordRequest(Temporary))), "Owner's password");

        // Nor change their own roles.
        var myself = (await accounts.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{company.Accounts.Id}")))!;
        await AssertRuleAsync(await accounts.PutAsJsonAsync(Uri($"/api/settings/users/{myself.Id}"), ToRequest(myself) with { RoleIds = [accountsRole.Id, company.SalespersonRoleId] }), "your own roles");

        // Task F.50: nor touch someone whose rights go beyond theirs (a reset would let them sign in as that person).
        var seller = (await accounts.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{company.Salesperson.Id}")))!;
        Assert.Contains("rights you don't have", seller.CannotEditReason, StringComparison.Ordinal);
        await AssertRuleAsync(await accounts.PostAsJsonAsync(Uri($"/api/settings/users/{seller.Id}/reset-password"), new ResetPasswordRequest(Temporary)), "rights you don't have");
        await AssertRuleAsync(await accounts.PutAsJsonAsync(Uri($"/api/settings/users/{seller.Id}"), ToRequest(seller) with { Email = "taken-over@example.com" }), "rights you don't have");
        await AssertRuleAsync(await accounts.PutAsJsonAsync(Uri($"/api/settings/users/{seller.Id}"), ToRequest(seller) with { IsActive = false }), "rights you don't have");
        var boss = (await accounts.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{company.Owner.Id}")))!;
        await AssertRuleAsync(await accounts.PutAsJsonAsync(Uri($"/api/settings/users/{boss.Id}"), ToRequest(boss)), "Only an Owner");

        // A colleague with the same role is theirs to manage; the Owner manages everyone.
        var colleague = new SaveUserRequest("Second Accountant", $"second-{NewMobile()}@example.com", NewMobile(), [accountsRole.Id], branch, null, true, Temporary, null);
        var second = (await (await accounts.PostAsJsonAsync(Uri("/api/settings/users"), colleague)).Content.ReadFromJsonAsync<UserDto>())!;
        Assert.Null(second.CannotEditReason);
        Assert.Equal(HttpStatusCode.OK, (await accounts.PutAsJsonAsync(Uri($"/api/settings/users/{second.Id}"), ToRequest(second) with { FullName = "Second Person" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await accounts.PostAsJsonAsync(Uri($"/api/settings/users/{second.Id}/reset-password"), new ResetPasswordRequest(Temporary))).StatusCode);
        Assert.Null((await owner.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{seller.Id}")))!.CannotEditReason);
    }

    /// <summary>Task F.50: "Branch" records are held to the manager's own branches, for themselves and for the people they manage.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_branch_manager_cannot_reach_other_branches_through_users(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner.Email, TestCompany.Password);
        var home = (await owner.GetFromJsonAsync<UserFormOptionsDto>(Uri("/api/settings/users/options")))!.Branches.Single().Id;
        var other = (await (await owner.PostAsJsonAsync(Uri("/api/settings/branches"),
            new SaveBranchRequest("Thrissur", $"B{Random.Shared.Next(1000, 9999)}", new AddressDto(null, null, "Thrissur", "680001"), "32", null, null, true, null))).Content.ReadFromJsonAsync<BranchDto>())!.Id;
        var grants = new List<RoleGrantDto> { new(Permissions.Leads, ["view"], "Branch"), new(Permissions.SettingsUsers, ["view", "create", "edit"], "All") };
        var role = (await (await owner.PostAsJsonAsync(Uri("/api/settings/roles"), new SaveRoleRequest("Branch manager", null, false, 0m, 0m, grants, null))).Content.ReadFromJsonAsync<RoleDto>())!;
        async Task<UserDto> AddAsync(long branchId)
        {
            var request = new SaveUserRequest("Manager", $"m-{NewMobile()}@example.com", NewMobile(), [role.Id], branchId, null, true, Temporary, null);
            using var response = await owner.PostAsJsonAsync(Uri("/api/settings/users"), request);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<UserDto>())!;
        }

        var manager = await AddAsync(home);
        var far = await AddAsync(other);
        using (var first = await SignInAsync(api, manager.Email, Temporary))
        {
            Assert.Equal(HttpStatusCode.OK, (await first.PostAsJsonAsync(Uri("/api/auth/change-password"), new ChangePasswordRequest(Temporary, "Changed2026"))).StatusCode);
        }

        using var client = await SignInAsync(api, manager.Email, "Changed2026");
        var me = (await client.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{manager.Id}")))!;
        await AssertRuleAsync(await client.PutAsJsonAsync(Uri($"/api/settings/users/{me.Id}"), ToRequest(me) with { AllowedBranchIds = [other] }), "branch");
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(Uri($"/api/settings/users/{me.Id}"), ToRequest(me) with { FullName = "New Name" })).StatusCode);
        await AssertRuleAsync(await client.PostAsJsonAsync(Uri($"/api/settings/users/{far.Id}/reset-password"), new ResetPasswordRequest(Temporary)), "branch");
        await AssertRuleAsync(await client.PostAsJsonAsync(Uri("/api/settings/users"),
            new SaveUserRequest("Sneaky", $"s-{NewMobile()}@example.com", NewMobile(), [role.Id], other, null, true, Temporary, null)), "branch");
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Roles_are_added_named_once_and_deleted_only_when_unused(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner.Email, TestCompany.Password);
        var screens = (await owner.GetFromJsonAsync<IReadOnlyList<PermissionScreenDto>>(Uri("/api/settings/roles/screens")))!;
        Assert.Equal(Permissions.Screens.Count, screens.Count);

        // A copy of Salesperson as "Showroom staff". Actions a screen doesn't offer are dropped.
        var sales = (await owner.GetFromJsonAsync<RoleDto>(Uri($"/api/settings/roles/{company.SalespersonRoleId}")))!;
        var copy = ToRequest(sales) with { Name = "Showroom staff", Version = null, Grants = [.. sales.Grants, new RoleGrantDto(Permissions.Dashboard, ["view", "delete"], "Branch")] };
        using var created = await owner.PostAsJsonAsync(Uri("/api/settings/roles"), copy);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var showroom = (await created.Content.ReadFromJsonAsync<RoleDto>())!;
        Assert.Equal(["view"], showroom.Grants.Single(g => g.ScreenKey == Permissions.Dashboard).Actions);
        Assert.Equal(sales.Grants.Count, showroom.Grants.Count);
        Assert.False(showroom.IsSystem);

        // Names are unique (any letter case); the starting roles keep theirs and can't be deleted; Owner is fixed.
        using var same = await owner.PostAsJsonAsync(Uri("/api/settings/roles"), copy with { Name = "showroom STAFF" });
        Assert.Contains("name", (await same.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        using var rename = await owner.PutAsJsonAsync(Uri($"/api/settings/roles/{sales.Id}"), ToRequest(sales) with { Name = "Sales" });
        Assert.Contains("name", (await rename.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        await AssertRuleAsync(await owner.DeleteAsync(Uri($"/api/settings/roles/{sales.Id}")), "starting roles");
        var roles = (await owner.GetFromJsonAsync<IReadOnlyList<RoleListItemDto>>(Uri("/api/settings/roles")))!;
        var ownerRole = (await owner.GetFromJsonAsync<RoleDto>(Uri($"/api/settings/roles/{roles.Single(r => r.IsFullAccess).Id}")))!;
        await AssertRuleAsync(await owner.PutAsJsonAsync(Uri($"/api/settings/roles/{ownerRole.Id}"), ToRequest(ownerRole)), "Owner role");

        // In use: the delete names who still has it.
        var options = (await owner.GetFromJsonAsync<UserFormOptionsDto>(Uri("/api/settings/users/options")))!;
        var staff = new SaveUserRequest("Karthik S", "karthik@example.com", NewMobile(), [showroom.Id], options.Branches.Single().Id, null, true, Temporary, null);
        var karthik = (await (await owner.PostAsJsonAsync(Uri("/api/settings/users"), staff)).Content.ReadFromJsonAsync<UserDto>())!;
        await AssertRuleAsync(await owner.DeleteAsync(Uri($"/api/settings/roles/{showroom.Id}")), "Karthik S");

        // Once nobody has it, it goes, and the name is free again.
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(Uri($"/api/settings/users/{karthik.Id}"), ToRequest(karthik) with { RoleIds = [sales.Id] })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/settings/roles/{showroom.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsJsonAsync(Uri("/api/settings/roles"), copy)).StatusCode);
    }

    // ---- helpers ----

    private static SaveRoleRequest ToRequest(RoleDto r) =>
        new(r.Name, r.Description, r.CanSeeCost, r.MaxDiscountPercent, r.PoApprovalLimit, r.Grants, r.Version);

    private static SaveUserRequest ToRequest(UserDto u) =>
        new(u.FullName, u.Email, u.Mobile ?? NewMobile(), u.RoleIds, u.DefaultBranchId!.Value, u.AllowedBranchIds, u.IsActive, null, u.Version);

    /// <summary>Mobile numbers are unique across the install, and every test shares one database per provider.</summary>
    private static string NewMobile() => "8" + Random.Shared.NextInt64(100_000_000, 999_999_999).ToString(System.Globalization.CultureInfo.InvariantCulture);

    private static async Task AssertRuleAsync(HttpResponseMessage response, string expected)
    {
        using (response)
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            var problem = (await response.Content.ReadFromJsonAsync<ProblemDetails>())!;
            Assert.Contains(expected, problem.Detail, StringComparison.OrdinalIgnoreCase);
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
        });
    }

    private static async Task<HttpClient> SignInAsync(WebApplicationFactory<Program> api, string login, string password)
    {
        var client = api.CreateClient();
        using var response = await client.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(login, password, false));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return client;
    }

    private static Uri Uri(string path) => new(path, UriKind.Relative);
}
