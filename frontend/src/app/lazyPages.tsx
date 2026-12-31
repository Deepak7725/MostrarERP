import { PageSkeleton } from '../features/coming-soon/PageSkeleton'
import { page, type Page } from './page'

// Pages loaded on demand, so their code stays out of the main bundle. The shell stays visible while one loads. The pages of
// the menu are fetched ahead (preload.ts, task H.6).

// Outside the shell: setup (used once per install), sign-in, the first password, and the customer's 3D link (task D.9: no sign-in).
export const SetupRoute = page(() => import('../features/setup/SetupPage').then((m) => m.SetupPage), <PageSkeleton full />)
export const LoginRoute = page(() => import('../features/auth/LoginPage').then((m) => m.LoginPage), <PageSkeleton full />)
export const ChangePasswordRoute = page(() => import('../features/auth/ChangePasswordPage').then((m) => m.ChangePasswordPage), <PageSkeleton full />)
export const SharedDesignRoute = page(() => import('../features/site-designer/share/SharedDesignPage').then((m) => m.SharedDesignPage))

// Overview and admin.
export const DashboardRoute = page(() => import('../features/dashboard/DashboardPage').then((m) => m.DashboardPage))
export const ReportsRoute = page(() => import('../features/reports/ReportsPage').then((m) => m.ReportsPage))
export const SettingsRoute = page(() => import('../features/settings/SettingsPage').then((m) => m.SettingsPage))
export const DataImportRoute = page(() => import('../features/dataImport/ImportPage').then((m) => m.ImportPage))
export const SystemRoute = page(() => import('../features/system/SystemPage').then((m) => m.SystemPage))
export const UiKitRoute = page(() => import('../features/ui-kit/UiKitPage').then((m) => m.UiKitPage))

// Sales: leads (task 1.2), follow-ups (1.3), customers (1.4), site designs (D.2), quotations (1.8), orders (2.2).
export const LeadsRoute = page(() => import('../features/crm/LeadsPage').then((m) => m.LeadsPage))
export const LeadRoute = page(() => import('../features/crm/LeadPage').then((m) => m.LeadPage))
export const LeadFormRoute = page(() => import('../features/crm/LeadFormPage').then((m) => m.LeadFormPage))
export const ConvertLeadRoute = page(() => import('../features/crm/CustomerFormPage').then((m) => m.ConvertLeadPage))
export const FollowUpsRoute = page(() => import('../features/crm/FollowUpsPage').then((m) => m.FollowUpsPage))
export const CustomersRoute = page(() => import('../features/crm/CustomersPage').then((m) => m.CustomersPage))
export const CustomerRoute = page(() => import('../features/crm/CustomerPage').then((m) => m.CustomerPage))
export const CustomerFormRoute = page(() => import('../features/crm/CustomerFormPage').then((m) => m.CustomerFormPage))
export const SiteDesignsRoute = page(() => import('../features/site-designer/SiteDesignsPage').then((m) => m.SiteDesignsPage))
export const SiteDesignRoute = page(() => import('../features/site-designer/SiteDesignPage').then((m) => m.SiteDesignPage))
export const ReadyCountersRoute = page(() => import('../features/site-designer/pieces/ReadyCountersPage').then((m) => m.ReadyCountersPage))
export const CopyCounterRoute = page(() => import('../features/site-designer/pieces/PartyPages').then((m) => m.CopyCounterPage))
export const ChangePartyRoute = page(() => import('../features/site-designer/pieces/PartyPages').then((m) => m.ChangePartyPage))
export const JoinCountersRoute = page(() => import('../features/site-designer/pieces/JoinPage').then((m) => m.JoinPage))
export const SiteDesignFormRoute = page(() => import('../features/site-designer/SiteDesignFormPage').then((m) => m.SiteDesignFormPage))
export const QuotationsRoute = page(() => import('../features/quotations/QuotationsPage').then((m) => m.QuotationsPage))
export const QuotationRoute = page(() => import('../features/quotations/QuotationPage').then((m) => m.QuotationPage))
export const QuotationFormRoute = page(() => import('../features/quotations/QuotationFormPage').then((m) => m.QuotationFormPage))
export const OrdersRoute = page(() => import('../features/orders/OrdersPage').then((m) => m.OrdersPage))
export const OrderRoute = page(() => import('../features/orders/OrderPage').then((m) => m.OrderPage))

// Catalogue: products (task 1.6) and the Design library (D.1).
export const ProductsRoute = page(() => import('../features/catalogue/ProductsPage').then((m) => m.ProductsPage))
export const ProductRoute = page(() => import('../features/catalogue/ProductPage').then((m) => m.ProductPage))
export const ProductFormRoute = page(() => import('../features/catalogue/ProductFormPage').then((m) => m.ProductFormPage))
export const PriceUpdateRoute = page(() => import('../features/catalogue/PriceUpdatePage').then((m) => m.PriceUpdatePage))
export const DesignLibraryRoute = page(() => import('../features/design-library/DesignLibraryPage').then((m) => m.DesignLibraryPage))

// Production: the board (task 2.4), job cards (2.3), dispatch (5.1).
export const BoardRoute = page(() => import('../features/job-cards/BoardPage').then((m) => m.BoardPage))
export const JobCardsRoute = page(() => import('../features/job-cards/JobCardsPage').then((m) => m.JobCardsPage))
export const JobCardRoute = page(() => import('../features/job-cards/JobCardPage').then((m) => m.JobCardPage))
export const JobCardFormRoute = page(() => import('../features/job-cards/JobCardFormPage').then((m) => m.JobCardFormPage))
export const DispatchRoute = page(() => import('../features/dispatch/DispatchPage').then((m) => m.DispatchPage))
export const ChallanRoute = page(() => import('../features/dispatch/ChallanPage').then((m) => m.ChallanPage))
export const ChallanFormRoute = page(() => import('../features/dispatch/ChallanFormPage').then((m) => m.ChallanFormPage))
export const InstallationRoute = page(() => import('../features/dispatch/InstallationPage').then((m) => m.InstallationPage))

// Stock and buying: materials (task 3.1), purchase orders and suppliers (3.2), goods receipts (3.3).
export const MaterialsRoute = page(() => import('../features/materials/MaterialsPage').then((m) => m.MaterialsPage))
export const MaterialRoute = page(() => import('../features/materials/MaterialPage').then((m) => m.MaterialPage))
export const MaterialFormRoute = page(() => import('../features/materials/MaterialFormPage').then((m) => m.MaterialFormPage))
export const PurchaseOrdersRoute = page(() => import('../features/purchase/PurchaseOrdersPage').then((m) => m.PurchaseOrdersPage))
export const PurchaseOrderRoute = page(() => import('../features/purchase/PurchaseOrderPage').then((m) => m.PurchaseOrderPage))
export const PurchaseOrderFormRoute = page(() => import('../features/purchase/PurchaseOrderFormPage').then((m) => m.PurchaseOrderFormPage))
export const GoodsReceiptsRoute = page(() => import('../features/purchase/GoodsReceiptsPage').then((m) => m.GoodsReceiptsPage))
export const GoodsReceiptRoute = page(() => import('../features/purchase/GoodsReceiptPage').then((m) => m.GoodsReceiptPage))
export const GoodsReceiptFormRoute = page(() => import('../features/purchase/GoodsReceiptFormPage').then((m) => m.GoodsReceiptFormPage))
export const SuppliersRoute = page(() => import('../features/purchase/SuppliersPage').then((m) => m.SuppliersPage))
export const SupplierRoute = page(() => import('../features/purchase/SupplierPage').then((m) => m.SupplierPage))
export const SupplierFormRoute = page(() => import('../features/purchase/SupplierFormPage').then((m) => m.SupplierFormPage))

// Money in: outstanding and credit notes (task 4.2), invoices (4.1), receipts (2.1).
export const OutstandingRoute = page(() => import('../features/collections/OutstandingPage').then((m) => m.OutstandingPage))
export const InvoicesRoute = page(() => import('../features/invoices/InvoicesPage').then((m) => m.InvoicesPage))
export const InvoiceRoute = page(() => import('../features/invoices/InvoicePage').then((m) => m.InvoicePage))
export const ReceiptsRoute = page(() => import('../features/receipts/ReceiptsPage').then((m) => m.ReceiptsPage))
export const CreditNotesRoute = page(() => import('../features/collections/CreditNotesPage').then((m) => m.CreditNotesPage))
export const CreditNoteRoute = page(() => import('../features/collections/CreditNotePage').then((m) => m.CreditNotePage))

// Money out (task 4.3).
export const PayablesRoute = page(() => import('../features/payables/PayablesPage').then((m) => m.PayablesPage))
export const SupplierBillsRoute = page(() => import('../features/payables/SupplierBillsPage').then((m) => m.SupplierBillsPage))
export const SupplierBillRoute = page(() => import('../features/payables/SupplierBillPage').then((m) => m.SupplierBillPage))
export const SupplierBillFormRoute = page(() => import('../features/payables/SupplierBillFormPage').then((m) => m.SupplierBillFormPage))
export const SupplierPaymentsRoute = page(() => import('../features/payables/SupplierPaymentsPage').then((m) => m.SupplierPaymentsPage))
export const SupplierPaymentRoute = page(() => import('../features/payables/SupplierPaymentPage').then((m) => m.SupplierPaymentPage))
export const ExpensesRoute = page(() => import('../features/payables/ExpensesPage').then((m) => m.ExpensesPage))
export const ExpenseRoute = page(() => import('../features/payables/ExpensePage').then((m) => m.ExpensePage))
export const ExpenseFormRoute = page(() => import('../features/payables/ExpenseFormPage').then((m) => m.ExpenseFormPage))

/** The pages behind each menu address: the list first, then the pages of one record. */
const PAGES: Record<string, Page[]> = {
  '': [DashboardRoute],
  leads: [LeadsRoute, LeadRoute, LeadFormRoute],
  'follow-ups': [FollowUpsRoute],
  customers: [CustomersRoute, CustomerRoute, CustomerFormRoute],
  'site-designs': [SiteDesignsRoute, SiteDesignRoute],
  quotations: [QuotationsRoute, QuotationRoute, QuotationFormRoute],
  orders: [OrdersRoute, OrderRoute],
  products: [ProductsRoute, ProductRoute, ProductFormRoute],
  'design-library': [DesignLibraryRoute],
  production: [BoardRoute],
  'job-cards': [JobCardsRoute, JobCardRoute, JobCardFormRoute],
  dispatch: [DispatchRoute, ChallanRoute, ChallanFormRoute, InstallationRoute],
  materials: [MaterialsRoute, MaterialRoute, MaterialFormRoute],
  'purchase-orders': [PurchaseOrdersRoute, PurchaseOrderRoute, PurchaseOrderFormRoute],
  'goods-receipts': [GoodsReceiptsRoute, GoodsReceiptRoute, GoodsReceiptFormRoute],
  suppliers: [SuppliersRoute, SupplierRoute, SupplierFormRoute],
  outstanding: [OutstandingRoute],
  invoices: [InvoicesRoute, InvoiceRoute],
  receipts: [ReceiptsRoute],
  'credit-notes': [CreditNotesRoute, CreditNoteRoute],
  payables: [PayablesRoute],
  'supplier-bills': [SupplierBillsRoute, SupplierBillRoute, SupplierBillFormRoute],
  'supplier-payments': [SupplierPaymentsRoute, SupplierPaymentRoute],
  expenses: [ExpensesRoute, ExpenseRoute, ExpenseFormRoute],
  reports: [ReportsRoute],
  settings: [SettingsRoute],
  import: [DataImportRoute],
  system: [SystemRoute],
}

/** The pages an address of the app opens: a list, or the pages of one record ("/orders/7"). */
export function pagesOf(pathname: string): Page[] {
  const [first, ...rest] = pathname.replace(/^\/|\/$/g, '').split('/')
  const pages = PAGES[first] ?? []
  return rest.length > 0 && pages.length > 1 ? pages.slice(1) : pages.slice(0, 1)
}
