using Mostrar.Application;
using Mostrar.Application.Authorization;
using Mostrar.Application.SystemAdmin;
using Mostrar.Domain.Identity;

namespace Mostrar.Tests.Unit;

/// <summary>Task 0.12: optional modules, switched-off screens and the audit log's names and values.</summary>
public class SystemScreenTests
{
    [Fact]
    public void Only_optional_modules_can_be_switched_and_each_screen_belongs_to_one()
    {
        var screens = Modules.All.SelectMany(m => m.Screens).ToList();
        Assert.Equal(screens.Count, screens.Distinct().Count());
        Assert.All(screens, s => Assert.NotNull(Permissions.Find(s)));

        // The main flow is always on (decided 19 Nov 2026).
        string[] core = [Permissions.Dashboard, Permissions.Leads, Permissions.Customers, Permissions.Quotations, Permissions.Orders,
            Permissions.JobCards, Permissions.Dispatch, Permissions.Invoices, Permissions.Receipts, Permissions.Products, Permissions.SettingsCompany];
        Assert.DoesNotContain(screens, core.Contains);
        Assert.Equal(4, Modules.All.Count);
    }

    [Fact]
    public void A_switched_off_module_is_closed_even_for_full_access()
    {
        var owner = EffectivePermissions.Combine(1, [new RoleGrants(true, true, null, null, new Dictionary<string, ScreenGrant>())], [])
            .WithOffScreens(Modules.ScreensOf([Modules.Inventory, "no-such-module"]));

        Assert.False(owner.Can(Permissions.Materials, PermissionActions.View));
        Assert.False(owner.Can(Permissions.PurchaseOrders, PermissionActions.Create));
        Assert.True(owner.Can(Permissions.Quotations, PermissionActions.View));
        Assert.DoesNotContain(owner.Grants(), g => g.Screen.Key == Permissions.GoodsReceipts);

        var view = PermissionsView.From(owner);
        Assert.False(view.Screens.ContainsKey(Permissions.Materials));
        Assert.Equal([Permissions.Materials, Permissions.PurchaseOrders, Permissions.GoodsReceipts, Permissions.Suppliers], view.OffScreens);
    }

    [Theory]
    [InlineData("Name", "Name")]
    [InlineData("DefaultBranchId", "Default branch id")]
    [InlineData("IsActive", "Active")]
    [InlineData("Issuer", "Issuer")]
    [InlineData("StateCode", "State code")]
    [InlineData("AddressLine1", "Address line 1")]
    public void Field_names_read_as_words(string field, string label) => Assert.Equal(label, AuditRecordTypes.FieldLabel(field));

    [Fact]
    public void Audit_values_are_shown_as_text()
    {
        var long_ = new string('x', AuditRecordTypes.MaxValueLength + 50);
        var json = $$$"""{"Name":{"old":"Thrissur","new":"Thrissur Shop"},"IsActive":{"old":true,"new":false},"Phone":{"old":null,"new":"98470"},"Limit":{"new":2.5},"Logo":{"new":"{{{long_}}}"}}""";
        var changes = AuditRecordTypes.ParseChanges(json);

        Assert.Equal(("Thrissur", "Thrissur Shop"), (changes[0].Old, changes[0].New));
        Assert.Equal(("Active", "Yes", "No"), (changes[1].Label, changes[1].Old, changes[1].New));
        Assert.Equal((null, "98470"), (changes[2].Old, changes[2].New));
        Assert.Equal((null, "2.5"), (changes[3].Old, changes[3].New));
        Assert.EndsWith("(1,050 characters)", changes[4].New, StringComparison.Ordinal);
        Assert.Equal(["Name", "Active", "Phone", "Limit", "Logo"], AuditRecordTypes.FieldNames(json));
    }

    [Fact]
    public void Record_types_have_friendly_names_and_modules()
    {
        Assert.Equal(("Branch", "Company & branches"), (AuditRecordTypes.NameOf("Branch"), AuditRecordTypes.ModuleOf("Branch")));
        Assert.Equal(("Scope probe", AuditRecordTypes.Other), (AuditRecordTypes.NameOf("ScopeProbe"), AuditRecordTypes.ModuleOf("ScopeProbe")));
        Assert.Contains("Branch", AuditRecordTypes.TypesOf("company & branches"));
        Assert.Equal(AuditRecordTypes.Other, AuditRecordTypes.Modules[^1]);
    }

    [Fact]
    public void Ist_days_start_at_half_past_six_the_evening_before_in_utc()
    {
        var day = new DateOnly(2026, 11, 19);
        Assert.Equal(new DateTime(2026, 11, 18, 18, 30, 0, DateTimeKind.Utc), IstDays.StartUtc(day));
        Assert.Equal(new DateTime(2026, 11, 19, 18, 30, 0, DateTimeKind.Utc), IstDays.EndUtc(day));
    }
}
