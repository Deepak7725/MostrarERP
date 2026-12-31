using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Mostrar.Application.Abstractions;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Platform;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence.Auditing;

namespace Mostrar.Infrastructure.Persistence;

/// <summary>
/// The single DbContext for both SQL Server and PostgreSQL. The provider is chosen outside (DbContextOptionsConfigurator);
/// nothing in here may depend on which database is used.
///
/// Built-in rules for every record type (task 0.3):
/// - Company filter: records with a CompanyId are only visible to that company's users (filter name "Company").
/// - Soft delete: deleted records are hidden (filter name "SoftDelete"); Remove() only marks them deleted.
/// - Audit: created/updated stamps, Version check, and an audit log row with old and new values, all in one transaction.
/// Super Admin system screens may skip a filter with IgnoreQueryFilters([AppDbContext.CompanyFilter]).
/// </summary>
public class AppDbContext(DbContextOptions<AppDbContext> options, ICurrentUser? currentUser = null, IClock? clock = null)
    : DbContext(options)
{
    public const string CompanyFilter = "Company";
    public const string SoftDeleteFilter = "SoftDelete";

    private readonly ICurrentUser _currentUser = currentUser ?? SystemCurrentUser.Instance;
    private readonly IClock _clock = clock ?? SystemClock.Instance;
    private bool _saving;

    public DbSet<Company> Companies => Set<Company>();

    public DbSet<Branch> Branches => Set<Branch>();

    public DbSet<BankAccount> BankAccounts => Set<BankAccount>();

    public DbSet<CompanyImage> CompanyImages => Set<CompanyImage>();

    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();

    public DbSet<ErrorLogEntry> ErrorLogs => Set<ErrorLogEntry>();

    public DbSet<ModuleSwitch> ModuleSwitches => Set<ModuleSwitch>();

    public DbSet<User> Users => Set<User>();

    public DbSet<Role> Roles => Set<Role>();

    public DbSet<UserRole> UserRoles => Set<UserRole>();

    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();

    public DbSet<UserBranch> UserBranches => Set<UserBranch>();

    public DbSet<TaxRate> TaxRates => Set<TaxRate>();

    public DbSet<MasterItem> MasterItems => Set<MasterItem>();

    public DbSet<HsnCode> HsnCodes => Set<HsnCode>();

    public DbSet<ProductionStage> ProductionStages => Set<ProductionStage>();

    public DbSet<NumberSeries> NumberSeries => Set<NumberSeries>();

    public DbSet<NumberCounter> NumberCounters => Set<NumberCounter>();

    public DbSet<Domain.Workflow.WorkflowSettings> WorkflowSettings => Set<Domain.Workflow.WorkflowSettings>();

    public DbSet<Domain.Workflow.StatusLabel> StatusLabels => Set<Domain.Workflow.StatusLabel>();

    public DbSet<Domain.Workflow.PrintLayout> PrintLayouts => Set<Domain.Workflow.PrintLayout>();

    public DbSet<Domain.Workflow.MessageTemplate> MessageTemplates => Set<Domain.Workflow.MessageTemplate>();

    public DbSet<Domain.Workflow.AlertRule> AlertRules => Set<Domain.Workflow.AlertRule>();

    public DbSet<Domain.Workflow.AlertRecipient> AlertRecipients => Set<Domain.Workflow.AlertRecipient>();

    public DbSet<Domain.Workflow.Alert> Alerts => Set<Domain.Workflow.Alert>();

    public DbSet<Domain.Records.Attachment> Attachments => Set<Domain.Records.Attachment>();

    public DbSet<Domain.Records.ActivityEntry> ActivityEntries => Set<Domain.Records.ActivityEntry>();

    public DbSet<Domain.Crm.Lead> Leads => Set<Domain.Crm.Lead>();

    public DbSet<Domain.Crm.Customer> Customers => Set<Domain.Crm.Customer>();

    public DbSet<Domain.Crm.CustomerContact> CustomerContacts => Set<Domain.Crm.CustomerContact>();

    public DbSet<Domain.Crm.CustomerShowroom> CustomerShowrooms => Set<Domain.Crm.CustomerShowroom>();

    public DbSet<Domain.Catalogue.Product> Products => Set<Domain.Catalogue.Product>();

    public DbSet<Domain.Catalogue.ProductVariant> ProductVariants => Set<Domain.Catalogue.ProductVariant>();

    public DbSet<Domain.Catalogue.ProductOption> ProductOptions => Set<Domain.Catalogue.ProductOption>();

    public DbSet<Domain.Inventory.Material> Materials => Set<Domain.Inventory.Material>();

    public DbSet<Domain.Purchase.Supplier> Suppliers => Set<Domain.Purchase.Supplier>();

    public DbSet<Domain.Purchase.PurchaseOrder> PurchaseOrders => Set<Domain.Purchase.PurchaseOrder>();

    public DbSet<Domain.Purchase.PurchaseOrderLine> PurchaseOrderLines => Set<Domain.Purchase.PurchaseOrderLine>();

    public DbSet<Domain.Purchase.GoodsReceipt> GoodsReceipts => Set<Domain.Purchase.GoodsReceipt>();

    public DbSet<Domain.Purchase.GoodsReceiptLine> GoodsReceiptLines => Set<Domain.Purchase.GoodsReceiptLine>();

    public DbSet<Domain.Purchase.SupplierBill> SupplierBills => Set<Domain.Purchase.SupplierBill>();

    public DbSet<Domain.Purchase.SupplierBillLine> SupplierBillLines => Set<Domain.Purchase.SupplierBillLine>();

    public DbSet<Domain.Purchase.SupplierPayment> SupplierPayments => Set<Domain.Purchase.SupplierPayment>();

    public DbSet<Domain.Purchase.SupplierPaymentAllocation> SupplierPaymentAllocations => Set<Domain.Purchase.SupplierPaymentAllocation>();

    public DbSet<Domain.Purchase.Expense> Expenses => Set<Domain.Purchase.Expense>();

    public DbSet<Domain.Inventory.StockMovement> StockMovements => Set<Domain.Inventory.StockMovement>();

    public DbSet<Domain.Website.WebsiteSettings> WebsiteSettings => Set<Domain.Website.WebsiteSettings>();

    public DbSet<Domain.Sales.Quotation> Quotations => Set<Domain.Sales.Quotation>();

    public DbSet<Domain.Sales.QuotationLine> QuotationLines => Set<Domain.Sales.QuotationLine>();

    public DbSet<Domain.Sales.SalesOrder> SalesOrders => Set<Domain.Sales.SalesOrder>();

    public DbSet<Domain.Sales.SalesOrderLine> SalesOrderLines => Set<Domain.Sales.SalesOrderLine>();

    public DbSet<Domain.Sales.Receipt> Receipts => Set<Domain.Sales.Receipt>();

    public DbSet<Domain.Sales.Invoice> Invoices => Set<Domain.Sales.Invoice>();

    public DbSet<Domain.Sales.InvoiceLine> InvoiceLines => Set<Domain.Sales.InvoiceLine>();

    public DbSet<Domain.Sales.InvoiceAdvance> InvoiceAdvances => Set<Domain.Sales.InvoiceAdvance>();

    public DbSet<Domain.Sales.OrderCredit> OrderCredits => Set<Domain.Sales.OrderCredit>();

    public DbSet<Domain.Sales.CreditRefund> CreditRefunds => Set<Domain.Sales.CreditRefund>();

    public DbSet<Domain.Sales.CreditRefundPart> CreditRefundParts => Set<Domain.Sales.CreditRefundPart>();

    public DbSet<Domain.Sales.InvoicePayment> InvoicePayments => Set<Domain.Sales.InvoicePayment>();

    public DbSet<Domain.Sales.CreditNote> CreditNotes => Set<Domain.Sales.CreditNote>();

    public DbSet<Domain.Sales.CreditNoteLine> CreditNoteLines => Set<Domain.Sales.CreditNoteLine>();

    public DbSet<Domain.Sales.QuotationDesign> QuotationDesigns => Set<Domain.Sales.QuotationDesign>();

    public DbSet<Domain.Production.JobCard> JobCards => Set<Domain.Production.JobCard>();

    public DbSet<Domain.Production.JobCardComponent> JobCardComponents => Set<Domain.Production.JobCardComponent>();

    public DbSet<Domain.Production.JobCardStage> JobCardStages => Set<Domain.Production.JobCardStage>();

    public DbSet<Domain.Dispatch.DeliveryChallan> DeliveryChallans => Set<Domain.Dispatch.DeliveryChallan>();

    public DbSet<Domain.Dispatch.DeliveryChallanJob> DeliveryChallanJobs => Set<Domain.Dispatch.DeliveryChallanJob>();

    public DbSet<Domain.Dispatch.DeliveryChallanPackage> DeliveryChallanPackages => Set<Domain.Dispatch.DeliveryChallanPackage>();

    public DbSet<Domain.Dispatch.Installation> Installations => Set<Domain.Dispatch.Installation>();

    public DbSet<Domain.Design.PaletteColour> PaletteColours => Set<Domain.Design.PaletteColour>();

    public DbSet<Domain.Design.DesignTheme> DesignThemes => Set<Domain.Design.DesignTheme>();

    public DbSet<Domain.Design.UnitType> UnitTypes => Set<Domain.Design.UnitType>();

    public DbSet<Domain.Design.Backdrop> Backdrops => Set<Domain.Design.Backdrop>();

    public DbSet<Domain.Design.DesignProp> DesignProps => Set<Domain.Design.DesignProp>();

    public DbSet<Domain.Design.ExtraCharge> ExtraCharges => Set<Domain.Design.ExtraCharge>();

    public DbSet<Domain.Design.ShopDesign> ShopDesigns => Set<Domain.Design.ShopDesign>();

    public DbSet<Domain.Design.ShopWall> ShopWalls => Set<Domain.Design.ShopWall>();

    public DbSet<Domain.Design.ShopOpening> ShopOpenings => Set<Domain.Design.ShopOpening>();

    public DbSet<Domain.Design.ShopUnit> ShopUnits => Set<Domain.Design.ShopUnit>();

    public DbSet<Domain.Design.ShopPlacement> ShopPlacements => Set<Domain.Design.ShopPlacement>();

    public DbSet<Domain.Design.ShopBase> ShopBases => Set<Domain.Design.ShopBase>();

    public DbSet<Domain.Design.BaseType> BaseTypes => Set<Domain.Design.BaseType>();

    public DbSet<Domain.Design.ShopTray> ShopTrays => Set<Domain.Design.ShopTray>();

    public DbSet<Domain.Design.ShopShelfLook> ShopShelfLooks => Set<Domain.Design.ShopShelfLook>();

    public DbSet<Domain.Design.TrayType> TrayTypes => Set<Domain.Design.TrayType>();

    /// <summary>Read by the company filter on every query (EF sends it as a parameter).</summary>
    public long? CurrentCompanyId => _currentUser.CompanyId;

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
        ApplyBaseRules(modelBuilder);
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        // CLAUDE.md rule 5: money is decimal(18,2) unless a property says otherwise (quantities 18,3; rates 9,4).
        configurationBuilder.Properties<decimal>().HavePrecision(18, 2);

        // CLAUDE.md rule 4: DateTime is UTC, and comes back marked as UTC from both databases.
        configurationBuilder.Properties<DateTime>().HaveConversion<UtcConverter>();
        configurationBuilder.Properties<DateTime?>().HaveConversion<NullableUtcConverter>();
    }

    /// <summary>Synchronous saves are not supported: the audit trail needs SaveChangesAsync.</summary>
    public override int SaveChanges(bool acceptAllChangesOnSuccess) =>
        throw new NotSupportedException("Use SaveChangesAsync. The save pipeline (audit log, soft delete) is async only.");

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        if (_saving)
        {
            return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken).ConfigureAwait(false);
        }

        _saving = true;
        try
        {
            var now = _clock.UtcNow;
            var pending = AuditTrail.StampAndCapture(ChangeTracker, _currentUser, now);
            if (pending.Count == 0)
            {
                return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken).ConfigureAwait(false);
            }

            // The change and its audit rows are saved in one transaction: either both are stored or neither.
            // (A caller that already opened a transaction keeps control of it.)
            var ownTransaction = Database.CurrentTransaction is null
                ? await Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false)
                : null;
            try
            {
                var count = await base.SaveChangesAsync(acceptAllChangesOnSuccess: true, cancellationToken).ConfigureAwait(false);
                AuditLogs.AddRange(AuditTrail.BuildRows(pending, _currentUser, now));
                await base.SaveChangesAsync(acceptAllChangesOnSuccess: true, cancellationToken).ConfigureAwait(false);
                if (ownTransaction is not null)
                {
                    await ownTransaction.CommitAsync(cancellationToken).ConfigureAwait(false);
                }

                return count;
            }
            finally
            {
                if (ownTransaction is not null)
                {
                    await ownTransaction.DisposeAsync().ConfigureAwait(false);
                }
            }
        }
        finally
        {
            _saving = false;
        }
    }

    private void ApplyBaseRules(ModelBuilder modelBuilder)
    {
        foreach (var entityType in modelBuilder.Model.GetEntityTypes().Where(t => t.BaseType is null).ToList())
        {
            var clr = entityType.ClrType;
            var entity = modelBuilder.Entity(clr);

            if (typeof(IVersioned).IsAssignableFrom(clr))
            {
                entity.Property(nameof(IVersioned.Version)).IsConcurrencyToken();
            }

            if (typeof(ISoftDeletable).IsAssignableFrom(clr))
            {
                var e = Expression.Parameter(clr, "e");
                var notDeleted = Expression.Not(Expression.Property(e, nameof(ISoftDeletable.IsDeleted)));
                entity.HasQueryFilter(SoftDeleteFilter, Expression.Lambda(notDeleted, e));
            }

            if (typeof(ICompanyOwned).IsAssignableFrom(clr))
            {
                var e = Expression.Parameter(clr, "e");
                var rowCompany = Expression.Convert(Expression.Property(e, nameof(ICompanyOwned.CompanyId)), typeof(long?));
                var userCompany = Expression.Property(Expression.Constant(this), nameof(CurrentCompanyId));
                entity.HasQueryFilter(CompanyFilter, Expression.Lambda(Expression.Equal(rowCompany, userCompany), e));

                entity.HasIndex(nameof(ICompanyOwned.CompanyId));
                entity.HasOne(typeof(Company)).WithMany().HasForeignKey(nameof(ICompanyOwned.CompanyId)).OnDelete(DeleteBehavior.Restrict);
            }
        }
    }

    private sealed class UtcConverter() : ValueConverter<DateTime, DateTime>(
        v => v.Kind == DateTimeKind.Utc ? v : v.Kind == DateTimeKind.Local ? v.ToUniversalTime() : DateTime.SpecifyKind(v, DateTimeKind.Utc),
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    private sealed class NullableUtcConverter() : ValueConverter<DateTime?, DateTime?>(
        v => v == null ? v : v.Value.Kind == DateTimeKind.Utc ? v : v.Value.Kind == DateTimeKind.Local ? v.Value.ToUniversalTime() : DateTime.SpecifyKind(v.Value, DateTimeKind.Utc),
        v => v == null ? v : DateTime.SpecifyKind(v.Value, DateTimeKind.Utc));
}
