using Mostrar.Application;
using Mostrar.Application.Authorization;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using static Mostrar.Domain.Identity.PermissionActions;

namespace Mostrar.Tests.Unit;

/// <summary>Task 0.6: the permission list, the default roles, combining roles, and the data-scope filter.</summary>
public class PermissionTests
{
    private static RoleGrants Role(bool canSeeCost, decimal? discount, decimal? po, params (string Screen, PermissionActions Actions, DataScope Scope)[] grants) =>
        new(false, canSeeCost, discount, po, grants.ToDictionary(g => g.Screen, g => new ScreenGrant(g.Actions, g.Scope)));

    [Fact]
    public void Screen_keys_are_unique_and_every_default_grant_fits_its_screen()
    {
        Assert.Equal(Permissions.Screens.Count, Permissions.Screens.Select(s => s.Key).Distinct().Count());
        foreach (var role in Permissions.DefaultRoles)
        {
            Assert.Equal(role.Grants.Count, role.Grants.Select(g => g.ScreenKey).Distinct().Count());
            foreach (var grant in role.Grants)
            {
                var screen = Permissions.Find(grant.ScreenKey);
                Assert.True(screen is not null, $"{role.Name}: unknown screen {grant.ScreenKey}");
                Assert.True((grant.Actions & ~screen.Actions) == None, $"{role.Name}: {grant.ScreenKey} has a column the screen does not use");
                Assert.True(screen.Scoped || grant.Scope == DataScope.All, $"{role.Name}: {grant.ScreenKey} has no scope, so it must be All");
            }
        }
    }

    [Fact]
    public void Salesperson_defaults_match_the_spec()
    {
        var sales = Permissions.DefaultRoles.Single(r => r.Name == Domain.Identity.Role.Salesperson);
        var leads = sales.Grants.Single(g => g.ScreenKey == Permissions.Leads);
        Assert.Equal(View | Create | Edit, leads.Actions);
        Assert.Equal(DataScope.Own, leads.Scope);
        Assert.False(sales.CanSeeCost);
        Assert.Equal(5m, sales.MaxDiscountPercent);
        Assert.DoesNotContain(sales.Grants, g => g.ScreenKey.StartsWith("settings.", StringComparison.Ordinal));
    }

    [Fact]
    public void Two_roles_combine_to_the_most_generous()
    {
        var sales = Role(false, 5m, 0m, (Permissions.Leads, View | Create | Edit, DataScope.Own), (Permissions.Quotations, View, DataScope.Own));
        var accounts = Role(true, 0m, 50_000m, (Permissions.Leads, View, DataScope.All), (Permissions.Invoices, View | Delete, DataScope.All));

        var both = EffectivePermissions.Combine(7, [sales, accounts], [1]);

        Assert.True(both.Can(Permissions.Leads, Create));
        Assert.Equal(DataScope.All, both.ScopeFor(Permissions.Leads));
        Assert.Equal(DataScope.Own, both.ScopeFor(Permissions.Quotations));
        Assert.True(both.Can(Permissions.Invoices, Delete));
        Assert.True(both.CanSeeCost);
        Assert.Equal(5m, both.MaxDiscountPercent);
        Assert.Equal(50_000m, both.PoApprovalLimit);
        Assert.False(both.Can(Permissions.SettingsUsers, View));
    }

    [Fact]
    public void No_limit_beats_any_number()
    {
        var limited = Role(false, 5m, 1000m);
        var unlimited = Role(false, null, null);

        var both = EffectivePermissions.Combine(7, [limited, unlimited], []);

        Assert.Null(both.MaxDiscountPercent);
        Assert.Null(both.PoApprovalLimit);
    }

    [Fact]
    public void Full_access_allows_every_column_a_screen_uses_and_nothing_else()
    {
        var owner = EffectivePermissions.Combine(1, [new RoleGrants(true, false, 5m, 0m, new Dictionary<string, ScreenGrant>())], []);

        Assert.True(owner.Can(Permissions.SettingsUsers, Delete));
        Assert.True(owner.Can(Permissions.Quotations, Approve));
        Assert.False(owner.Can(Permissions.Dashboard, Delete)); // the dashboard has no Delete column
        Assert.False(owner.Can("no.such.screen", View));
        Assert.Equal(DataScope.All, owner.ScopeFor(Permissions.Leads));
        Assert.True(owner.CanSeeCost);
        Assert.Null(owner.MaxDiscountPercent);
        Assert.Equal(Permissions.Screens.Count, PermissionsView.From(owner).Screens.Count);
    }

    [Fact]
    public void Nobody_and_super_admin_have_no_business_permissions()
    {
        Assert.False(EffectivePermissions.None.Can(Permissions.Dashboard, View));
        var superAdmin = EffectivePermissions.SuperAdmin(1);
        Assert.True(superAdmin.IsSuperAdmin);
        Assert.False(superAdmin.Can(Permissions.Dashboard, View));
        Assert.Empty(PermissionsView.From(superAdmin).Screens);
    }

    [Fact]
    public void Permissions_view_lists_actions_and_scope_as_words()
    {
        var sales = EffectivePermissions.Combine(7, [Role(false, 5m, 0m, (Permissions.Leads, View | Create | Edit, DataScope.Own))], []);

        var lead = PermissionsView.From(sales).Screens[Permissions.Leads];

        Assert.Equal(["view", "create", "edit"], lead.Actions);
        Assert.Equal("Own", lead.Scope);
    }

    // ---- data scope (in memory; the database version runs in the integration tests) ----

    private sealed class Probe : IAuditable, IBranchOwned, IAssignable
    {
        public required string Name { get; init; }

        public DateTime CreatedAtUtc { get; init; }

        public long? CreatedById { get; init; }

        public DateTime UpdatedAtUtc { get; init; }

        public long? UpdatedById { get; init; }

        public long? BranchId { get; init; }

        public long? AssignedToId { get; init; }
    }

    private static readonly Probe[] Rows =
    [
        new() { Name = "mine", CreatedById = 7, BranchId = 1 },
        new() { Name = "assigned to me", CreatedById = 8, AssignedToId = 7, BranchId = 2 },
        new() { Name = "colleague, my branch", CreatedById = 8, BranchId = 1 },
        new() { Name = "other branch", CreatedById = 9, BranchId = 3 },
    ];

    [Theory]
    [InlineData(DataScope.Own, "mine,assigned to me")]
    [InlineData(DataScope.Branch, "mine,assigned to me,colleague, my branch")]
    [InlineData(DataScope.All, "mine,assigned to me,colleague, my branch,other branch")]
    public void Data_scope_filters_rows(DataScope scope, string expected)
    {
        var names = Rows.AsQueryable().WithinScope(scope, 7, [1, 2]).Select(r => r.Name);

        Assert.Equal(expected, string.Join(",", names));
    }
}
