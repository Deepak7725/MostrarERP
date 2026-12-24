using Mostrar.Domain.Identity;
using static Mostrar.Domain.Identity.PermissionActions;

namespace Mostrar.Application;

/// <summary>
/// The permission list (spec §2.4, task 0.6). Defined once here and used everywhere: endpoints say
/// <c>[HasPermission(Permissions.Leads, PermissionActions.Create)]</c>, the front end's menu uses the same screen keys
/// (frontend/src/app/nav.ts), and the role grid (task 0.8) is built from <see cref="Screens"/>.
/// One row per screen, with its own data scope (decided 18 Nov 2026). A permission key is "screen.action",
/// for example "crm.lead.create".
/// </summary>
public static class Permissions
{
    // Screen keys (the row ids). Keep in step with nav.ts.
    public const string Dashboard = "dashboard";
    public const string Leads = "crm.lead";
    public const string FollowUps = "crm.followup";
    public const string Customers = "crm.customer";
    public const string SiteDesigns = "design.site";
    public const string SiteDesignBackdrops = "design.backdrop";
    public const string SiteDesignLibraries = "design.library";
    public const string Quotations = "sales.quotation";
    public const string Orders = "sales.order";
    public const string JobCards = "production.jobcard";
    public const string ProductionBoard = "production.board";
    public const string Materials = "inventory.material";
    public const string Suppliers = "purchase.supplier";
    public const string PurchaseOrders = "purchase.order";
    public const string GoodsReceipts = "purchase.receipt";
    public const string Dispatch = "dispatch.delivery";
    public const string Invoices = "billing.invoice";
    public const string Receipts = "billing.receipt";
    public const string Outstanding = "billing.outstanding";
    public const string CreditNotes = "billing.creditnote";
    public const string SupplierBills = "billing.supplierbill";
    public const string Expenses = "billing.expense";
    public const string SupplierPayments = "billing.supplierpayment";
    public const string Payables = "billing.payable";
    public const string Products = "catalogue.product";
    public const string Reports = "reports";
    public const string SettingsCompany = "settings.company";
    public const string SettingsUsers = "settings.users";
    public const string SettingsNumbering = "settings.numbering";
    public const string SettingsMasters = "settings.masters";
    public const string SettingsWorkflow = "settings.workflow";
    public const string DataImport = "settings.import";
    public const string AuditLog = "settings.audit";

    private const PermissionActions Crud = View | Create | Edit | Delete;

    /// <summary>
    /// Every row of the grid, in menu order. Only actions and scopes something checks (task F.51, kept by PermissionBoxesTests):
    /// Dashboard and Reports count within the data scope of the screens behind them, so they have none of their own.
    /// Rights saved earlier for a removed box are ignored, and go when the role is next saved.
    /// </summary>
    public static IReadOnlyList<PermissionScreen> Screens { get; } =
    [
        new(Dashboard, "Overview", "Dashboard", View, Scoped: false),

        new(Leads, "Sales", "Leads", Crud | Export, Scoped: true),
        new(FollowUps, "Sales", "Follow-ups", View | Edit, Scoped: true),
        new(Customers, "Sales", "Customers", View | Create | Edit | Export, Scoped: true),
        new(SiteDesigns, "Sales", "Site designs", Crud | Export, Scoped: true),
        new(SiteDesignBackdrops, "Sales", "Site designs: add backdrops", Create, Scoped: false),
        new(SiteDesignLibraries, "Sales", "Site designer libraries (props, palette, themes)", Crud, Scoped: false),
        new(Quotations, "Sales", "Quotations", Crud | Approve | Export, Scoped: true),
        new(Orders, "Sales", "Orders", View | Create | Edit | Export, Scoped: true),

        new(JobCards, "Operations", "Job cards", Crud | Export | Print, Scoped: true),
        new(ProductionBoard, "Operations", "Production board", View | Edit, Scoped: true),
        new(Materials, "Operations", "Materials", View | Create | Edit | Export, Scoped: false),
        new(Suppliers, "Operations", "Suppliers", View | Create | Edit | Export, Scoped: false),
        new(PurchaseOrders, "Operations", "Purchase orders", Crud | Approve | Export | Print, Scoped: true),
        new(GoodsReceipts, "Operations", "Goods receipts", Crud | Export, Scoped: true),
        new(Dispatch, "Operations", "Dispatch", Crud | Export | Print, Scoped: true),

        new(Invoices, "Finance", "Invoices", Crud | Export | Print, Scoped: true),
        new(Receipts, "Finance", "Receipts", View | Create | Delete | Export | Print, Scoped: true),
        new(CreditNotes, "Finance", "Credit notes", Crud | Export | Print, Scoped: true),
        new(Outstanding, "Finance", "Outstanding", View | Export | Print, Scoped: true),
        new(SupplierBills, "Finance", "Supplier bills", Crud | Export, Scoped: true),
        new(SupplierPayments, "Finance", "Supplier payments", Crud | Export, Scoped: true),
        new(Payables, "Finance", "Payables", View | Export | Print, Scoped: true),
        new(Expenses, "Finance", "Expenses", Crud | Export, Scoped: true),

        new(Products, "Catalogue", "Products", View | Create | Edit | Export, Scoped: false),

        new(Reports, "Insights", "Reports", View | Export | Print, Scoped: false),

        new(SettingsCompany, "Settings", "Company and branches", View | Edit, Scoped: false),
        new(SettingsUsers, "Settings", "Users, roles and permissions", Crud | Export, Scoped: false),
        new(SettingsNumbering, "Settings", "Numbering", View | Edit, Scoped: false),
        new(SettingsMasters, "Settings", "Tax and lists", Crud, Scoped: false),
        new(SettingsWorkflow, "Settings", "Workflow, templates and notifications", View | Edit, Scoped: false),
        new(DataImport, "Settings", "Data import", View | Create, Scoped: false),
        new(AuditLog, "Settings", "Audit log (shows every old and new value, costs included)", View | Export, Scoped: false), // task 5.8
    ];

    private static readonly Dictionary<string, PermissionScreen> ByKey = Screens.ToDictionary(s => s.Key, StringComparer.Ordinal);

    public static PermissionScreen? Find(string screenKey) => ByKey.GetValueOrDefault(screenKey);

    /// <summary>"crm.lead" + Create → "crm.lead.create".</summary>
    public static string Key(string screenKey, PermissionActions action) =>
        $"{screenKey}.{action.ToString().ToLowerInvariant()}";

    /// <summary>
    /// Starting rights of the Salesperson and Accounts roles (spec §2.4 table, spread over screens; approved by the
    /// owner on 18 Nov 2026). The Owner role is full access and needs no rows. A missing screen means no access.
    /// </summary>
    public static IReadOnlyList<DefaultRole> DefaultRoles { get; } =
    [
        new(
            Role.Salesperson,
            "Leads, follow-ups, customers, site designs, quotations and orders; own records.",
            CanSeeCost: false,
            MaxDiscountPercent: 5m,
            PoApprovalLimit: 0m,
            [
                new(Dashboard, View, DataScope.All),
                new(Leads, View | Create | Edit, DataScope.Own),
                new(FollowUps, View | Edit, DataScope.Own),
                new(Customers, View | Create | Edit, DataScope.Own),
                new(SiteDesigns, View | Create | Edit, DataScope.Own),
                new(SiteDesignBackdrops, Create, DataScope.All),
                new(SiteDesignLibraries, View, DataScope.All),
                new(Quotations, View | Create | Edit, DataScope.Own),
                new(Orders, View | Create | Edit, DataScope.Own),
                new(JobCards, View, DataScope.Own),
                new(ProductionBoard, View, DataScope.Own),
                new(Dispatch, View, DataScope.Own),
                new(Invoices, View, DataScope.Own),
                new(Receipts, View, DataScope.Own),
                new(CreditNotes, View, DataScope.Own),
                new(Outstanding, View, DataScope.Own),
                new(Products, View, DataScope.All),
                new(Reports, View, DataScope.All),
            ]),
        new(
            Role.Accounts,
            "Invoices, receipts, outstanding, supplier bills and expenses; sees everything else read-only.",
            CanSeeCost: true,
            MaxDiscountPercent: 0m,
            PoApprovalLimit: 0m,
            [
                new(Dashboard, View, DataScope.All),
                new(Leads, View, DataScope.All),
                new(FollowUps, View, DataScope.All),
                new(Customers, View, DataScope.All),
                new(SiteDesigns, View, DataScope.All),
                new(Quotations, View, DataScope.All),
                new(Orders, View, DataScope.All),
                new(Materials, View, DataScope.All),
                new(Suppliers, View, DataScope.All),
                new(PurchaseOrders, View, DataScope.All),
                new(GoodsReceipts, View, DataScope.All),
                new(Dispatch, View, DataScope.All),
                new(Invoices, Crud | Export | Print, DataScope.All),
                new(Receipts, Create | View | Export | Print, DataScope.All), // cancelling a receipt (Delete) is the Owner's
                new(CreditNotes, Create | View | Export | Print, DataScope.All), // cancelling a credit note (Delete) is the Owner's
                new(Outstanding, View | Export | Print, DataScope.All),
                new(SupplierBills, Crud | Export, DataScope.All),
                new(SupplierPayments, Create | View | Export, DataScope.All), // cancelling a payment (Delete) is the Owner's
                new(Payables, View | Export | Print, DataScope.All),
                new(Expenses, Crud | Export, DataScope.All),
                new(Products, View, DataScope.All),
                new(Reports, View, DataScope.All),
            ]),
    ];
}

/// <summary>One row of the grid: its key, menu group, label, usable columns, and whether it has a data scope.</summary>
public sealed record PermissionScreen(string Key, string Group, string Label, PermissionActions Actions, bool Scoped);

public sealed record DefaultGrant(string ScreenKey, PermissionActions Actions, DataScope Scope);

public sealed record DefaultRole(
    string Name,
    string Description,
    bool CanSeeCost,
    decimal? MaxDiscountPercent,
    decimal? PoApprovalLimit,
    IReadOnlyList<DefaultGrant> Grants);
