using FluentValidation;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Auth;
using Mostrar.Application.Authorization;
using Mostrar.Application.Search;
using Mostrar.Application.Setup;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Setup;

namespace Mostrar.Infrastructure;

public static class DependencyInjection
{
    /// <summary>
    /// Registers the database, first-time setup and shared services.
    /// <paramref name="dataPath"/> is the private App_Data folder: saved setup (encrypted), setup key, Data Protection keys.
    /// The API starts even when no database is configured; setup is then required and using the database fails clearly.
    /// </summary>
    public static IServiceCollection AddPersistence(this IServiceCollection services, string dataPath, bool dpapiMachine = false)
    {
        var paths = new SetupPaths(dataPath);
        services.AddSingleton(paths);

        // Data Protection encrypts the saved connection string. Its keys live in App_Data/keys and,
        // on Windows, are themselves protected with DPAPI. Back up App_Data with the database.
        // Shared hosting (Plesk) has no user profile for the site, so user-scope DPAPI fails there:
        // DataProtection:Dpapi = Machine uses the computer's DPAPI key instead.
        var dataProtection = services.AddDataProtection()
            .SetApplicationName("Mostrar ERP")
            .PersistKeysToFileSystem(new DirectoryInfo(paths.DataProtectionKeys));
        if (OperatingSystem.IsWindows())
        {
            dataProtection.ProtectKeysWithDpapi(protectToLocalMachine: dpapiMachine);
        }

        services.AddSingleton<SetupConfigStore>();
        services.AddSingleton<IDatabaseConfig>(sp => sp.GetRequiredService<SetupConfigStore>());
        services.AddSingleton<SetupKey>();
        services.AddScoped<ISetupService, SetupService>();

        // Sign-in (task 0.5). The API adds the access-token issuer, the cookies and the signed-in user.
        services.AddScoped<IAuthService, AuthService>();

        // Permissions (task 0.6): the signed-in user's roles, combined, loaded once per request.
        services.AddScoped<ICurrentPermissions, PermissionService>();

        // Settings → Company and Branches (task 0.7).
        services.AddScoped<Application.Settings.ICompanySettingsService, Settings.CompanySettingsService>();
        services.AddScoped<Application.Settings.IBranchService, Settings.BranchService>();
        services.AddScoped<Application.Settings.IUserAdminService, Settings.UserAdminService>();
        services.AddScoped<Application.Settings.IRoleAdminService, Settings.RoleAdminService>();

        // Numbering engine and Settings → Numbering (task 0.9).
        services.AddScoped<Application.Numbering.INumberingService, Numbering.NumberingService>();
        services.AddScoped<Application.Numbering.INumberingSettingsService, Settings.NumberingSettingsService>();

        // Settings → Tax and Lists (task 0.10). Later modules add IUsageCheck<T> rows for what they point at.
        services.AddScoped<Application.Settings.ITaxSettingsService, Settings.TaxSettingsService>();
        services.AddScoped<Application.Settings.IMasterListService, Settings.MasterListService>();
        services.AddScoped<Settings.UsageChecker>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.TaxRate>, Settings.HsnCodesUseTaxRates>();

        // Settings → Workflow, Templates and Notifications (task 0.11). Job cards register IUsageCheck<ProductionStage> later.
        services.AddScoped<Application.Settings.IWorkflowSettingsService, Settings.WorkflowSettingsService>();
        services.AddScoped<Application.Settings.ITemplateSettingsService, Settings.TemplateSettingsService>();
        services.AddScoped<Application.Settings.INotificationSettingsService, Settings.NotificationSettingsService>();

        // System screens for our team (task 0.12).
        services.AddScoped<Application.SystemAdmin.IAuditLogService, SystemAdmin.AuditLogService>();
        services.AddScoped<Application.SystemAdmin.IErrorLogService, SystemAdmin.ErrorLogService>();
        services.AddSingleton<Application.SystemAdmin.IErrorRecorder, SystemAdmin.ErrorRecorder>();
        services.AddScoped<Application.SystemAdmin.IModuleSwitchService, SystemAdmin.ModuleSwitchService>();
        services.AddScoped<Application.SystemAdmin.IUserLimitService, SystemAdmin.UserLimitService>();
        services.AddScoped<Application.SystemAdmin.ISystemInfoService, SystemAdmin.SystemInfoService>();

        // Page patterns (task 1.1): files on disk, attachments + activity per record, Excel export, top-bar search.
        // Modules register an IRecordType (attachments/activity) and an IGlobalSearchProvider (search) of their own.
        services.AddSingleton<Application.Files.IFileStore>(sp => new Files.DiskFileStore(
            sp.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>()["Files:Path"] is { Length: > 0 } filesPath
                ? filesPath
                : Path.Combine(paths.DataPath, "files")));
        services.AddSingleton<Files.DocumentCopies>();
        services.AddScoped<Application.Records.IRecordAccess, Records.RecordAccess>();
        services.AddScoped<Application.Records.IAttachmentService, Records.AttachmentService>();
        services.AddScoped<Application.Records.IActivityService, Records.ActivityService>();
        services.AddScoped<Application.Records.IActivityRecorder, Records.ActivityRecorder>();
        services.AddSingleton<Application.Exporting.IExcelExporter, Exporting.ExcelExporter>();
        services.AddScoped<Application.Search.IGlobalSearchService, Search.GlobalSearchService>();

        // Leads (task 1.2): service, attachments/activity, top-bar search, and the list items it uses.
        services.AddScoped<Application.Crm.ILeadService, Crm.LeadService>();
        services.AddScoped<Application.Records.IRecordType, Crm.LeadRecordType>();
        services.AddScoped<IGlobalSearchProvider, Crm.LeadSearchProvider>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.MasterItem>, Crm.LeadsUseListItems>();

        // Catalogue (task 1.6): service, photos/activity, top-bar search, and "list item in use" for the Settings lists.
        services.AddScoped<Application.Catalogue.IProductService, Catalogue.ProductService>();
        services.AddScoped<Application.Records.IRecordType, Catalogue.ProductRecordType>();
        services.AddScoped<IGlobalSearchProvider, Catalogue.ProductSearchProvider>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.MasterItem>, Catalogue.ProductsUseListItems>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.TaxRate>, Catalogue.ProductsUseTaxRates>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.HsnCode>, Catalogue.ProductsUseHsnCodes>();
        services.AddScoped<Application.Inventory.IMaterialService, Inventory.MaterialService>();
        services.AddScoped<Application.Import.IDataImportService, Import.DataImportService>();
        services.AddScoped<Application.Inventory.IStockMoveService, Inventory.StockMoveService>();
        services.AddScoped<Application.Records.IRecordType, Inventory.MaterialRecordType>();
        services.AddScoped<IGlobalSearchProvider, Inventory.MaterialSearchProvider>();
        services.AddScoped<Inventory.MaterialsUseListItems>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.MasterItem>>(sp => sp.GetRequiredService<Inventory.MaterialsUseListItems>());
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.TaxRate>>(sp => sp.GetRequiredService<Inventory.MaterialsUseListItems>());
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.HsnCode>>(sp => sp.GetRequiredService<Inventory.MaterialsUseListItems>());

        // Suppliers and purchase orders (task 3.2).
        services.AddScoped<Application.Purchase.ISupplierService, Purchase.SupplierService>();
        services.AddScoped<IGlobalSearchProvider, Purchase.SupplierSearchProvider>();
        services.AddScoped<Application.Purchase.IPurchaseOrderService, Purchase.PurchaseOrderService>();
        services.AddScoped<Application.Purchase.IPurchaseOrderDocuments, Purchase.PurchaseOrderDocuments>();
        services.AddScoped<Application.Records.IRecordType, Purchase.PurchaseOrderRecordType>();
        services.AddScoped<IGlobalSearchProvider, Purchase.PurchaseOrderSearchProvider>();
        // Goods receipts (task 3.3).
        services.AddScoped<Application.Purchase.IGoodsReceiptService, Purchase.GoodsReceiptService>();
        services.AddScoped<Application.Records.IRecordType, Purchase.GoodsReceiptRecordType>();
        services.AddScoped<IGlobalSearchProvider, Purchase.GoodsReceiptSearchProvider>();
        services.AddScoped<Purchase.PurchaseOrdersUseListItems>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.TaxRate>>(sp => sp.GetRequiredService<Purchase.PurchaseOrdersUseListItems>());
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.MasterItem>>(sp => sp.GetRequiredService<Purchase.PurchaseOrdersUseListItems>());

        // Supplier bills, supplier payments, payables and expenses (task 4.3).
        services.AddScoped<Application.Purchase.ISupplierBillService, Purchase.SupplierBillService>();
        services.AddScoped<Application.Records.IRecordType, Purchase.SupplierBillRecordType>();
        services.AddScoped<IGlobalSearchProvider, Purchase.SupplierBillSearchProvider>();
        services.AddScoped<Application.Purchase.ISupplierPaymentService, Purchase.SupplierPaymentService>();
        services.AddScoped<Application.Records.IRecordType, Purchase.SupplierPaymentRecordType>();
        services.AddScoped<Application.Purchase.IPayablesService, Purchase.PayablesService>();
        services.AddScoped<Application.Purchase.IExpenseService, Purchase.ExpenseService>();
        services.AddScoped<Application.Records.IRecordType, Purchase.ExpenseRecordType>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.MasterItem>, Purchase.ExpensesUseListItems>();

        // Customers (task 1.4): service, attachments/activity and top-bar search.
        services.AddScoped<Application.Crm.ICustomerService, Crm.CustomerService>();
        services.AddScoped<Application.Records.IRecordType, Crm.CustomerRecordType>();
        services.AddScoped<IGlobalSearchProvider, Crm.CustomerSearchProvider>();

        // Settings → Website (task 1.5 part) and website enquiries → leads.
        services.AddScoped<Application.Website.IWebsiteSettingsService, Website.WebsiteSettingsService>();
        services.AddScoped<Application.Website.IWebsiteEnquiryService, Website.WebsiteEnquiryService>();

        // Quotations (task 1.8): service, attachments/activity, top-bar search, "in use" checks, and the hourly expiry.
        services.AddScoped<Sales.QuotationService>(); // the order service records the customer's yes with it (task G.3)
        services.AddScoped<Application.Sales.IQuotationService>(p => p.GetRequiredService<Sales.QuotationService>());
        services.AddScoped<Application.Sales.IQuotationDocuments, Sales.QuotationDocuments>();
        services.AddScoped<Application.Records.IRecordType, Sales.QuotationRecordType>();
        // Sales orders (task 2.2): service, attachments/activity and top-bar search.
        services.AddScoped<Application.Sales.ISalesOrderService, Sales.SalesOrderService>();
        services.AddScoped<Application.Records.IRecordType, Sales.SalesOrderRecordType>();
        services.AddScoped<IGlobalSearchProvider, Sales.SalesOrderSearchProvider>();
        // Receipts (task 2.1): advance receipts against orders.
        services.AddScoped<Application.Sales.IReceiptService, Sales.ReceiptService>();
        services.AddScoped<IGlobalSearchProvider, Sales.ReceiptSearchProvider>();
        // Invoices (task 4.1): GST tax invoices from orders.
        services.AddScoped<Application.Sales.IInvoiceService, Sales.InvoiceService>();
        services.AddScoped<Application.Sales.ITallyExportService, Sales.TallyExportService>();
        services.AddScoped<Application.Records.IRecordType, Sales.InvoiceRecordType>();
        services.AddScoped<IGlobalSearchProvider, Sales.InvoiceSearchProvider>();
        // Collections (task 4.2): credit notes, outstanding with ageing, payment reminders.
        services.AddScoped<Application.Sales.ICreditNoteService, Sales.CreditNoteService>();
        services.AddScoped<Application.Sales.ICreditRefundService, Sales.CreditRefundService>();
        services.AddScoped<Application.Records.IRecordType, Sales.CreditNoteRecordType>();
        services.AddScoped<Application.Sales.IOutstandingService, Sales.OutstandingService>();

        // Dispatch & installation (task 5.1).
        services.AddScoped<Application.Dispatch.IChallanService, Dispatch.ChallanService>();
        services.AddScoped<Application.Dispatch.IInstallationService, Dispatch.InstallationService>();
        services.AddScoped<Application.Records.IRecordType, Dispatch.ChallanRecordType>();
        services.AddScoped<Application.Records.IRecordType, Dispatch.InstallationRecordType>();

        // Dashboard (task 4.4).
        services.AddScoped<Application.Dashboard.IDashboardService, Dashboard.DashboardService>();
        services.AddScoped<Application.Reports.IReportService, Reports.ReportService>();

        // Job cards (task 2.3).
        services.AddScoped<Application.Production.IJobCardService, Production.JobCardService>();
        services.AddScoped<Application.Records.IRecordType, Production.JobCardRecordType>();
        services.AddScoped<IGlobalSearchProvider, Production.JobCardSearchProvider>();
        services.AddScoped<Application.Sales.IQuotationDesignService,Sales.QuotationDesignService>(); // design revisions (task 1.10)
        services.AddScoped<Application.Records.IRecordType, Sales.QuotationDesignRecordType>();
        services.AddScoped<IGlobalSearchProvider, Sales.QuotationSearchProvider>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Catalogue.ProductVariant>, Sales.QuotationsUseVariants>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.MasterItem>, Sales.QuotationsUseListItems>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.TaxRate>, Sales.QuotationsUseTaxRates>();
        services.AddScoped<Application.Notifications.IAlertService, Notifications.AlertService>(); // the bell (task 1.11), refreshed hourly
        services.AddScoped<Jobs.JobCompany>();
        services.AddScoped<Application.Design.IDesignLibraryService, Design.DesignLibraryService>(); // task D.1
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Catalogue.ProductVariant>, Design.PropsUseVariants>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.MasterItem>, Design.DesignLibraryUsesListItems>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.TaxRate>, Design.ExtraChargesUseTax>();
        services.AddScoped<Application.Settings.IUsageCheck<Domain.Masters.HsnCode>, Design.ExtraChargesUseTax>();
        services.AddScoped<Application.Design.IShopDesignService, Design.ShopDesignService>(); // task D.2
        services.AddScoped<Application.Design.IShopDesignSheets, Design.ShopDesignSheets>(); // task D.8
        services.AddScoped<Application.Design.ISharedDesigns, Design.SharedDesigns>(); // task D.9
        services.AddScoped<Application.Records.IRecordType, Design.ShopDesignRecordType>();
        services.AddScoped<IGlobalSearchProvider, Design.ShopDesignSearchProvider>();
        services.AddHostedService<Jobs.HourlyJobs>();

        services.TryAddSingleton<IClock>(SystemClock.Instance);
        services.TryAddScoped<ICurrentUser>(_ => SystemCurrentUser.Instance);
        services.TryAddSingleton<ITextSearch, TextSearch>();
        services.TryAddSingleton<IPasswordHasher, PasswordHasher>();
        services.AddValidatorsFromAssemblyContaining<CompleteSetupRequestValidator>(includeInternalTypes: true);

        services.AddDbContext<AppDbContext>((sp, options) =>
        {
            var settings = sp.GetRequiredService<IDatabaseConfig>().Current
                ?? throw new InvalidOperationException("No database is configured yet. Complete the first-time setup.");
            DbContextOptionsConfigurator.Configure(options, settings);
        });

        return services;
    }
}
