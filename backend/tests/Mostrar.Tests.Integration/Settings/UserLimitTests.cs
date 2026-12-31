using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Mostrar.Application.Auth;
using Mostrar.Application.Paging;
using Mostrar.Application.Settings;
using Mostrar.Application.SystemAdmin;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Organisation;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Settings;

/// <summary>
/// Task K.7 "Done when": the sixth active user is refused on both databases, and the company's Owner cannot change the number.
/// A test company starts with four active users and one Super Admin.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class UserLimitTests(DatabasesFixture databases)
{
    [Fact]
    public void A_new_company_starts_with_five() => Assert.Equal(5, new Company("New company", "33").MaxActiveUsers);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_sixth_active_user_is_refused_until_one_is_switched_off(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var support = await SignInAsync(api, company.SuperAdmin);
        using var owner = await SignInAsync(api, company.Owner);
        await SetLimitAsync(support, company.CompanyId, 5);
        Assert.Equal((4, 5), await UsedAsync(owner)); // the Super Admin does not count

        var fifth = await ReadAsync<UserDto>(await AddAsync(owner, company));
        await AssertFullAsync(await AddAsync(owner, company));
        Assert.Equal((5, 5), await UsedAsync(owner));

        // A switched-off user takes no place; switching them on does.
        var off = await ReadAsync<UserDto>(await AddAsync(owner, company, active: false));
        await AssertFullAsync(await SaveAsync(owner, off, isActive: true));
        Assert.False((await GetAsync(owner, off.Id)).IsActive);

        // Switch one off: the place is free again, for the other one.
        await ReadAsync<UserDto>(await SaveAsync(owner, fifth, isActive: false));
        await ReadAsync<UserDto>(await SaveAsync(owner, await GetAsync(owner, off.Id), isActive: true));
        await AssertFullAsync(await AddAsync(owner, company));

        // Another company has its own places.
        var other = await TestCompany.CreateAsync(databases, provider);
        await SetLimitAsync(support, other.CompanyId, 5);
        using var otherOwner = await SignInAsync(api, other.Owner);
        await ReadAsync<UserDto>(await AddAsync(otherOwner, other));

        // Empty = no limit.
        await SetLimitAsync(support, company.CompanyId, null);
        await ReadAsync<UserDto>(await AddAsync(owner, company));
        Assert.Equal((6, null), await UsedAsync(owner));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Over_the_limit_nobody_is_signed_out_and_users_can_still_be_edited(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var support = await SignInAsync(api, company.SuperAdmin);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        await SetLimitAsync(support, company.CompanyId, 2);

        Assert.Equal(HttpStatusCode.NoContent, (await sales.PostAsync(Uri("/api/auth/refresh"), null)).StatusCode);
        var seller = await GetAsync(owner, company.Salesperson.Id);
        seller = await ReadAsync<UserDto>(await SaveAsync(owner, seller with { FullName = "New Name" }, isActive: true));
        Assert.Equal("New Name", seller.FullName);
        await AssertRefusedAsync(await AddAsync(owner, company), "You have 4 active users and the limit is 2. Switch off 3 before adding one, or contact support.");

        // Switching off works, but at 3 of 2 nobody comes back on.
        seller = await ReadAsync<UserDto>(await SaveAsync(owner, seller, isActive: false));
        await AssertRefusedAsync(await SaveAsync(owner, seller, isActive: true), "You have 3 active users and the limit is 2. Switch off 2 before adding one, or contact support.");

        // The others still sign in, also after a new password.
        using var accounts = await SignInAsync(api, company.Accounts);
        using (var reset = await owner.PostAsJsonAsync(Uri($"/api/settings/users/{company.Accounts.Id}/reset-password"), new ResetPasswordRequest("Welcome2026")))
        {
            Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        }

        using var again = await SignInAsync(api, company.Accounts, "Welcome2026");
    }

    /// <summary>In its own database: the shared one must not go back a migration.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_company_from_before_the_update_gets_five(DatabaseProvider provider)
    {
        var own = new DatabasesFixture();
        try
        {
            var company = await TestCompany.CreateAsync(own, provider);
            await using var db = await own.CreateContextAsync(provider);
            await db.GetService<IMigrator>().MigrateAsync("CounterDesigns");
            await db.Database.MigrateAsync();
            Assert.Equal(5, await db.Companies.Where(c => c.Id == company.CompanyId).Select(c => c.MaxActiveUsers).SingleAsync());
        }
        finally
        {
            await own.DisposeAsync();
        }
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Two_switched_on_at_the_same_moment_cannot_both_take_the_last_place(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var support = await SignInAsync(api, company.SuperAdmin);
        using var owner = await SignInAsync(api, company.Owner);
        var one = await ReadAsync<UserDto>(await AddAsync(owner, company, active: false));
        var two = await ReadAsync<UserDto>(await AddAsync(owner, company, active: false));
        await SetLimitAsync(support, company.CompanyId, 5);

        var statuses = await databases.AtOnceAsync(provider,
            db => db.Users.Where(u => u.Id == one.Id || u.Id == two.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.Version, u => u.Version)),
            () => SaveAsync(owner, one, isActive: true),
            () => SaveAsync(owner, two, isActive: true));

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.UnprocessableEntity], statuses);
        Assert.Equal((5, 5), await UsedAsync(owner));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Several_at_the_same_moment_cannot_all_take_the_last_place(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var support = await SignInAsync(api, company.SuperAdmin);
        using var owner = await SignInAsync(api, company.Owner);
        var off = await ReadAsync<UserDto>(await AddAsync(owner, company, active: false));
        var alsoOff = await ReadAsync<UserDto>(await AddAsync(owner, company, active: false));
        await SetLimitAsync(support, company.CompanyId, 5);

        // The two rows are held, so without the company's lock both would have counted a free place before either is saved.
        var statuses = await databases.AtOnceAsync(provider,
            db => db.Users.Where(u => u.Id == off.Id || u.Id == alsoOff.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.Version, u => u.Version)),
            () => AddAsync(owner, company),
            () => SaveAsync(owner, off, isActive: true),
            () => SaveAsync(owner, alsoOff, isActive: true));

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.UnprocessableEntity, HttpStatusCode.UnprocessableEntity], statuses);
        Assert.Equal((5, 5), await UsedAsync(owner));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Only_the_super_admin_changes_the_number(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var support = await SignInAsync(api, company.SuperAdmin);
        using var owner = await SignInAsync(api, company.Owner);
        var before = await SetLimitAsync(support, company.CompanyId, 5);
        Assert.Equal((4, 5), (before.ActiveUsers, before.MaxActiveUsers));

        // The Owner: not through System, and a number slipped into the company profile is ignored.
        var address = Uri($"/api/system/user-limits/{company.CompanyId}");
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync(Uri("/api/system/user-limits"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.PutAsJsonAsync(address, new SetUserLimitRequest(50, before.Version))).StatusCode);
        var profile = (await owner.GetFromJsonAsync<JsonObject>(Uri("/api/settings/company")))!;
        Assert.False(profile.ContainsKey("maxActiveUsers"));
        profile["maxActiveUsers"] = 50;
        using (var saved = await owner.PutAsJsonAsync(Uri("/api/settings/company"), profile))
        {
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }

        var now = await LimitAsync(support, company.CompanyId);
        Assert.Equal(5, now.MaxActiveUsers);

        // The Super Admin: 1 to 1000 or empty, on the version they saw.
        foreach (var wrong in new[] { 0, 1001 })
        {
            using var refused = await support.PutAsJsonAsync(address, new SetUserLimitRequest(wrong, now.Version));
            Assert.Contains("maxActiveUsers", (await refused.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        }

        Assert.Equal(HttpStatusCode.Conflict, (await support.PutAsJsonAsync(address, new SetUserLimitRequest(8, now.Version - 1))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await support.PutAsJsonAsync(address, new SetUserLimitRequest(8, null))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await support.PutAsJsonAsync(address, new { version = now.Version })).StatusCode); // left out is not "no limit"
        Assert.Equal(HttpStatusCode.NotFound, (await support.PutAsJsonAsync(Uri("/api/system/user-limits/999999999"), new SetUserLimitRequest(8, 1))).StatusCode);
        Assert.Equal(8, (await SetLimitAsync(support, company.CompanyId, 8)).MaxActiveUsers);

        // Audited with the old and new number.
        var audit = (await support.GetFromJsonAsync<PagedResult<AuditRowDto>>(Uri($"/api/system/audit?companyId={company.CompanyId}&recordType=Company&userId={company.SuperAdmin.Id}")))!;
        var detail = (await support.GetFromJsonAsync<AuditDetailDto>(Uri($"/api/system/audit/{audit.Items[0].Id}")))!;
        var change = Assert.Single(detail.Changes);
        Assert.Equal(("MaxActiveUsers", "5", "8"), (change.Field, change.Old, change.New));
    }

    // ---- helpers ----

    private static async Task<UserLimitDto> LimitAsync(HttpClient support, long companyId) =>
        (await support.GetFromJsonAsync<IReadOnlyList<UserLimitDto>>(Uri("/api/system/user-limits")))!.Single(c => c.CompanyId == companyId);

    private static async Task<UserLimitDto> SetLimitAsync(HttpClient support, long companyId, int? most) =>
        await ReadAsync<UserLimitDto>(await support.PutAsJsonAsync(Uri($"/api/system/user-limits/{companyId}"), new SetUserLimitRequest(most, (await LimitAsync(support, companyId)).Version)));

    private static async Task<(int Active, int? Max)> UsedAsync(HttpClient owner)
    {
        var options = (await owner.GetFromJsonAsync<UserFormOptionsDto>(Uri("/api/settings/users/options")))!;
        return (options.ActiveUsers, options.MaxActiveUsers);
    }

    private static async Task<UserDto> GetAsync(HttpClient owner, long id) => (await owner.GetFromJsonAsync<UserDto>(Uri($"/api/settings/users/{id}")))!;

    private static Task<HttpResponseMessage> AddAsync(HttpClient owner, TestCompany company, bool active = true) =>
        owner.PostAsJsonAsync(Uri("/api/settings/users"), new SaveUserRequest(
            "One More", $"more-{Guid.NewGuid():N}@example.com", NewMobile(), [company.SalespersonRoleId], company.Owner.DefaultBranchId!.Value, null, active, "Welcome2026", null));

    private static Task<HttpResponseMessage> SaveAsync(HttpClient owner, UserDto u, bool isActive) =>
        owner.PutAsJsonAsync(Uri($"/api/settings/users/{u.Id}"), new SaveUserRequest(
            u.FullName, u.Email, u.Mobile ?? NewMobile(), u.RoleIds, u.DefaultBranchId!.Value, u.AllowedBranchIds, isActive, null, u.Version));

    private static string NewMobile() => "8" + Random.Shared.NextInt64(100_000_000, 999_999_999).ToString(System.Globalization.CultureInfo.InvariantCulture);

    private static Task AssertFullAsync(HttpResponseMessage response) =>
        AssertRefusedAsync(response, "You have used all 5 users. Switch one off, or contact support to add more.");

    private static async Task AssertRefusedAsync(HttpResponseMessage response, string expected)
    {
        using (response)
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
            Assert.Equal(expected, (await response.Content.ReadFromJsonAsync<ProblemDetails>())!.Detail);
        }
    }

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
        });
    }

    private static async Task<HttpClient> SignInAsync(WebApplicationFactory<Program> api, User user, string password = TestCompany.Password)
    {
        var client = api.CreateClient();
        using var response = await client.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(user.Email, password, false));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return client;
    }

    private static Uri Uri(string path) => new(path, UriKind.Relative);
}
