namespace Mostrar.Application;

/// <summary>
/// The optional modules the Super Admin can switch off per company (System → Feature switches, spec §1, task 0.12).
/// Decided 19 Nov 2026: only these six; the main flow (leads, customers, quotations, orders, job cards, invoices,
/// receipts, products, dashboard, settings) is always on. Everything starts on.
/// A module that is off takes its screens away from every user, the Owner too, so its menu items, pages and API
/// endpoints are refused through the normal permission check. Keep in step with frontend/src/features/system.
/// </summary>
public static class Modules
{
    public const string SiteDesigner = "site-designer";
    public const string Inventory = "inventory";
    public const string Dispatch = "dispatch";
    public const string SupplierBillsExpenses = "supplier-bills-expenses";
    public const string Website = "website";
    public const string Reports = "reports";

    public static IReadOnlyList<ModuleDefinition> All { get; } =
    [
        new(SiteDesigner, "Site designer", "Measure the shop, design it in 3D and quote from the design.", [Permissions.SiteDesigns, Permissions.SiteDesignBackdrops, Permissions.SiteDesignLibraries]),
        new(Inventory, "Inventory & purchase", "Materials and stock, purchase orders and goods receipts.", [Permissions.Materials, Permissions.PurchaseOrders, Permissions.GoodsReceipts]),
        new(Dispatch, "Dispatch", "Packing, delivery challans and installation visits.", [Permissions.Dispatch]),
        new(SupplierBillsExpenses, "Supplier bills & expenses", "Bills from suppliers and day-to-day expenses.", [Permissions.SupplierBills, Permissions.Expenses]),
        new(Website, "Website showcase", "Publishing chosen products to the company website.", [Permissions.Website]),
        new(Reports, "Reports", "Sales, pipeline, production, stock and outstanding reports.", [Permissions.Reports]),
    ];

    private static readonly Dictionary<string, ModuleDefinition> ByKey = All.ToDictionary(m => m.Key, StringComparer.Ordinal);

    public static ModuleDefinition? Find(string key) => ByKey.GetValueOrDefault(key);

    /// <summary>The screens taken away by the given switched-off modules (unknown keys are ignored).</summary>
    public static IReadOnlySet<string> ScreensOf(IEnumerable<string> offModuleKeys) =>
        offModuleKeys.Select(Find).OfType<ModuleDefinition>().SelectMany(m => m.Screens).ToHashSet(StringComparer.Ordinal);
}

/// <summary>One optional module and the permission screens it covers.</summary>
public sealed record ModuleDefinition(string Key, string Name, string Description, IReadOnlyList<string> Screens);
