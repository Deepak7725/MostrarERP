using System.Net;
using System.Net.Http.Json;
using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Auth;
using Mostrar.Application.Authorization;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Organisation;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Database;
using Npgsql;

namespace Mostrar.Tests.Integration.Auth;

/// <summary>
/// Task 0.6 "Done when": a test user per role sees only their menu items; a blocked API returns 403;
/// Salesperson queries return only their own rows. Every test runs on SQL Server and on PostgreSQL.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class PermissionsTests(DatabasesFixture databases)
{
    private const string Password = TestCompany.Password;

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Each_role_gets_its_own_screens(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);

        var owner = await PermissionsOfAsync(api, company.Owner);
        Assert.True(owner.IsFullAccess);
        Assert.Equal(Permissions.Screens.Count, owner.Screens.Count);
        Assert.Contains("delete", owner.Screens[Permissions.SettingsUsers].Actions);

        var sales = await PermissionsOfAsync(api, company.Salesperson);
        Assert.Equal(["view", "create", "edit"], sales.Screens[Permissions.Leads].Actions);
        Assert.Equal("Own", sales.Screens[Permissions.Leads].Scope);
        Assert.False(sales.CanSeeCost);
        Assert.Equal(5m, sales.MaxDiscountPercent);
        Assert.DoesNotContain(sales.Screens.Keys, k => k.StartsWith("settings.", StringComparison.Ordinal));
        Assert.DoesNotContain(Permissions.Materials, sales.Screens.Keys);

        var accounts = await PermissionsOfAsync(api, company.Accounts);
        Assert.Equal(["view"], accounts.Screens[Permissions.Leads].Actions);
        Assert.Contains("delete", accounts.Screens[Permissions.Invoices].Actions);
        Assert.True(accounts.CanSeeCost);
        Assert.DoesNotContain(Permissions.JobCards, accounts.Screens.Keys);

        // Two roles: the most generous wins.
        var both = await PermissionsOfAsync(api, company.SalesAndAccounts);
        Assert.Equal(["view", "create", "edit"], both.Screens[Permissions.Leads].Actions);
        Assert.Equal("All", both.Screens[Permissions.Leads].Scope);
        Assert.True(both.CanSeeCost);
        Assert.Equal(5m, both.MaxDiscountPercent);

        var superAdmin = await PermissionsOfAsync(api, company.SuperAdmin);
        Assert.True(superAdmin.IsSuperAdmin);
        Assert.Empty(superAdmin.Screens);
    }

    /// <summary>Task G.6: the names after "Waiting for", the same for everyone.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Doers_name_the_roles_that_hold_each_right(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        var doers = await GetJsonAsync(api, company.Salesperson, "/api/auth/doers");
        Assert.Equal("Accounts", doers.GetProperty("billing.receipt.create").GetString());
        Assert.Equal("the Owner", doers.GetProperty("purchase.order.approve").GetString());
        Assert.False(doers.TryGetProperty("billing.receipt.edit", out _)); // no such box
        Assert.Equal(HttpStatusCode.Unauthorized, await StatusAsync(api, null, HttpMethod.Get, "/api/auth/doers"));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_blocked_call_gets_403(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);

        Assert.Equal(HttpStatusCode.OK, await StatusAsync(api, company.Owner, HttpMethod.Post, "/api/test-only/leads"));
        Assert.Equal(HttpStatusCode.OK, await StatusAsync(api, company.Salesperson, HttpMethod.Post, "/api/test-only/leads"));
        Assert.Equal(HttpStatusCode.Forbidden, await StatusAsync(api, company.Accounts, HttpMethod.Post, "/api/test-only/leads"));
        Assert.Equal(HttpStatusCode.Forbidden, await StatusAsync(api, company.SuperAdmin, HttpMethod.Post, "/api/test-only/leads"));
        Assert.Equal(HttpStatusCode.Unauthorized, await StatusAsync(api, null, HttpMethod.Post, "/api/test-only/leads"));

        // System pages are for our team only.
        Assert.Equal(HttpStatusCode.OK, await StatusAsync(api, company.SuperAdmin, HttpMethod.Get, "/api/test-only/system"));
        Assert.Equal(HttpStatusCode.Forbidden, await StatusAsync(api, company.Owner, HttpMethod.Get, "/api/test-only/system"));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Cost_fields_are_left_out_without_see_cost(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);

        var forAccounts = await GetJsonAsync(api, company.Accounts, "/api/test-only/product");
        var forSales = await GetJsonAsync(api, company.Salesperson, "/api/test-only/product");

        Assert.Equal(1200m, forAccounts.GetProperty("costPrice").GetDecimal());
        Assert.False(forSales.TryGetProperty("costPrice", out _));
        Assert.Equal(2450m, forSales.GetProperty("sellingPrice").GetDecimal());
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_role_change_applies_at_the_next_request(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var client = await SignedInClientAsync(api, company.Salesperson);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync(Uri("/api/test-only/leads"), null)).StatusCode);

        // The Owner takes "create leads" away from Salesperson (the screen for this is task 0.8).
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(company.Owner.Id, company.CompanyId)))
        {
            var row = await db.RolePermissions.SingleAsync(p => p.RoleId == company.SalespersonRoleId && p.ScreenKey == Permissions.Leads);
            row.Change(PermissionActions.View, DataScope.Own);
            await db.SaveChangesAsync();
        }

        // Same session, no sign-in again: refused at once.
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(Uri("/api/test-only/leads"), null)).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Rights_saved_before_a_box_was_removed_are_ignored(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(company.Owner.Id, company.CompanyId)))
        {
            // As a role saved before task F.51 looks in the database.
            var rows = await db.RolePermissions.Where(p => p.RoleId == company.SalespersonRoleId).ToListAsync();
            rows.Single(r => r.ScreenKey == Permissions.Quotations)
                .Change(PermissionActions.View | PermissionActions.Create | PermissionActions.Edit | PermissionActions.Print, DataScope.Own);
            rows.Single(r => r.ScreenKey == Permissions.Orders).Change(PermissionActions.Print, DataScope.Own);
            rows.Single(r => r.ScreenKey == Permissions.Reports).Change(PermissionActions.View, DataScope.Own);
            await db.SaveChangesAsync();
        }

        var mine = await PermissionsOfAsync(api, company.Salesperson);
        Assert.Equal(["view", "create", "edit"], mine.Screens[Permissions.Quotations].Actions);
        Assert.Equal("Own", mine.Screens[Permissions.Quotations].Scope);
        Assert.DoesNotContain(Permissions.Orders, mine.Screens.Keys);
        Assert.Equal("All", mine.Screens[Permissions.Reports].Scope);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Setup_seeds_three_roles_with_the_owner_full_and_fixed(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider, new TestUser(company.Owner.Id, company.CompanyId));

        var roles = await db.Roles.OrderBy(r => r.Name).ToListAsync();
        Assert.Equal([Role.Accounts, Role.Owner, Role.Salesperson], roles.Select(r => r.Name));
        var owner = roles.Single(r => r.Name == Role.Owner);
        Assert.True(owner.IsFullAccess);
        Assert.Throws<InvalidOperationException>(() => owner.SetLimits(false, 5m, 0m));
        Assert.Empty(await db.RolePermissions.Where(p => p.RoleId == owner.Id).ToListAsync());

        // Every grid change is in the audit log (rows are stored per company).
        Assert.True(await db.AuditLogs.AnyAsync(a => a.EntityType == nameof(RolePermission) && a.CompanyId == company.CompanyId));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Data_scope_filters_rows_in_the_database(DatabaseProvider provider)
    {
        // A throwaway database with one extra record type, so the filter is checked as real SQL on each database.
        var settings = await databases.GetAsync(provider);
        var scoped = settings with { ConnectionString = WithDatabase(settings, $"mostrar_scope_{Guid.NewGuid():N}"[..28]) };
        await using (var setupDb = new ScopeTestContext(scoped, null))
        {
            await setupDb.Database.EnsureCreatedAsync();
        }

        try
        {
            long companyId;
            await using (var db = new ScopeTestContext(scoped, null))
            {
                var company = new Company("Scope test", "33");
                db.Companies.Add(company);
                await db.SaveChangesAsync();
                companyId = company.Id;
            }

            async Task AddAsync(string name, long createdBy, long branchId, long? assignedTo = null)
            {
                await using var db = new ScopeTestContext(scoped, new TestUser(createdBy, companyId, branchId));
                db.Add(new ScopeProbe(name, assignedTo));
                await db.SaveChangesAsync();
            }

            await AddAsync("mine", createdBy: 7, branchId: 1);
            await AddAsync("assigned to me", createdBy: 8, branchId: 2, assignedTo: 7);
            await AddAsync("colleague, my branch", createdBy: 8, branchId: 1);
            await AddAsync("other branch", createdBy: 9, branchId: 3);

            await using var read = new ScopeTestContext(scoped, new TestUser(7, companyId, 1));
            async Task<string> NamesAsync(DataScope scope) =>
                string.Join(",", await read.Set<ScopeProbe>().WithinScope(scope, 7, [1, 2]).OrderBy(p => p.Id).Select(p => p.Name).ToListAsync());

            Assert.Equal("mine,assigned to me", await NamesAsync(DataScope.Own));
            Assert.Equal("mine,assigned to me,colleague, my branch", await NamesAsync(DataScope.Branch));
            Assert.Equal("mine,assigned to me,colleague, my branch,other branch", await NamesAsync(DataScope.All));
        }
        finally
        {
            await using var drop = new ScopeTestContext(scoped, null);
            await drop.Database.EnsureDeletedAsync();
        }
    }

    [Fact]
    public void Every_protected_endpoint_names_a_real_screen_and_column()
    {
        var attributes = typeof(Program).Assembly.GetTypes()
            .Concat([typeof(TestOnlyController)])
            .SelectMany(t => t.GetMethods().Cast<MemberInfo>().Append(t))
            .SelectMany(m => m.GetCustomAttributes<HasPermissionAttribute>());

        foreach (var attribute in attributes)
        {
            var screen = Permissions.Find(attribute.ScreenKey);
            Assert.True(screen is not null, $"Unknown screen in {attribute}");
            Assert.True((screen.Actions & attribute.Action) == attribute.Action, $"{attribute}: the screen has no such column");
        }
    }

    // ---- helpers ----

    private sealed record ScreenAccess(string[] Actions, string Scope);

    private sealed record MyPermissions(
        bool IsSuperAdmin,
        bool IsFullAccess,
        bool CanSeeCost,
        decimal? MaxDiscountPercent,
        decimal? PoApprovalLimit,
        Dictionary<string, ScreenAccess> Screens);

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

    private static async Task<HttpClient> SignedInClientAsync(WebApplicationFactory<Program> api, User user)
    {
        var client = api.CreateClient();
        using var signIn = await client.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(user.Email, Password, false));
        Assert.Equal(HttpStatusCode.OK, signIn.StatusCode);
        return client;
    }

    private static async Task<MyPermissions> PermissionsOfAsync(WebApplicationFactory<Program> api, User user)
    {
        using var client = await SignedInClientAsync(api, user);
        return (await client.GetFromJsonAsync<MyPermissions>(Uri("/api/auth/permissions")))!;
    }

    private static async Task<HttpStatusCode> StatusAsync(WebApplicationFactory<Program> api, User? user, HttpMethod method, string path)
    {
        using var client = user is null ? api.CreateClient() : await SignedInClientAsync(api, user);
        using var response = await client.SendAsync(new HttpRequestMessage(method, Uri(path)));
        return response.StatusCode;
    }

    private static async Task<JsonElement> GetJsonAsync(WebApplicationFactory<Program> api, User user, string path)
    {
        using var client = await SignedInClientAsync(api, user);
        return await client.GetFromJsonAsync<JsonElement>(Uri(path));
    }

    private static string WithDatabase(DatabaseSettings settings, string name) => settings.Provider switch
    {
        DatabaseProvider.SqlServer => new SqlConnectionStringBuilder(settings.ConnectionString) { InitialCatalog = name }.ConnectionString,
        _ => new NpgsqlConnectionStringBuilder(settings.ConnectionString) { Database = name }.ConnectionString,
    };

    private static Uri Uri(string path) => new(path, UriKind.Relative);
}

/// <summary>A record type that exists only in the scope test's own database.</summary>
public class ScopeProbe : BranchEntity, IAssignable
{
    public string Name { get; private set; } = string.Empty;

    public long? AssignedToId { get; private set; }

    private ScopeProbe()
    {
    }

    public ScopeProbe(string name, long? assignedToId)
    {
        Name = name;
        AssignedToId = assignedToId;
    }
}

public sealed class ScopeTestContext(DatabaseSettings settings, ICurrentUser? user)
    : AppDbContext(DbContextOptionsConfigurator.Build(settings), user)
{
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ScopeProbe>().Property(p => p.Name).HasMaxLength(100);
        base.OnModelCreating(modelBuilder);
    }
}

/// <summary>A company with the three starting roles, two branches and one user per case, all with the same password.</summary>
public sealed record TestCompany(
    long CompanyId,
    long SalespersonRoleId,
    User Owner,
    User Salesperson,
    User Accounts,
    User SalesAndAccounts,
    User SuperAdmin)
{
    public const string Password = "Mostrar#2026";

    public static async Task<TestCompany> CreateAsync(DatabasesFixture databases, DatabaseProvider provider)
    {
        await using var db = await databases.CreateContextAsync(provider);
        var company = new Company($"Mostrar {Guid.NewGuid():N}"[..30], "33");
        company.SetGstin("33ABCDE1234F1Z7"); // invoices cannot be raised without one
        company.SetMaxActiveUsers(null); // UserLimitTests sets one (task K.7)
        db.Companies.Add(company);
        await db.SaveChangesAsync();

        var headOffice = new Branch(company.Id, "Head office", $"H{Random.Shared.Next(10000, 99999)}");
        db.Branches.Add(headOffice);
        var roles = await RoleSeeder.SeedDefaultRolesAsync(db, company.Id);

        var hash = new PasswordHasher().Hash(Password);
        User Person(string role, params string[] more)
        {
            var user = User.ForCompany(company.Id, headOffice.Id, $"Test {role}", $"{role.ToLowerInvariant()}-{Guid.NewGuid():N}@example.com", null, hash, mustChangePassword: false);
            foreach (var name in more.Prepend(role))
            {
                user.AddRole(roles[name].Id);
            }

            db.Users.Add(user);
            return user;
        }

        var result = new TestCompany(
            company.Id,
            roles[Role.Salesperson].Id,
            Person(Role.Owner),
            Person(Role.Salesperson),
            Person(Role.Accounts),
            Person(Role.Salesperson, Role.Accounts),
            User.SuperAdmin("Test support", $"support-{Guid.NewGuid():N}@example.com", hash));
        db.Users.Add(result.SuperAdmin);
        await db.SaveChangesAsync();
        return result;
    }
}
