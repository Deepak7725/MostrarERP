import { lazy, Suspense, type ReactNode } from 'react'
import { PageSkeleton } from '../features/coming-soon/PageSkeleton'

// Pages loaded on demand, so their code stays out of the main bundle.
const UiKit = lazy(() => import('../features/ui-kit/UiKitPage').then((m) => ({ default: m.UiKitPage })))
const Setup = lazy(() => import('../features/setup/SetupPage').then((m) => ({ default: m.SetupPage })))
const SharedDesign = lazy(() => import('../features/site-designer/share/SharedDesignPage').then((m) => ({ default: m.SharedDesignPage })))
const Login = lazy(() => import('../features/auth/LoginPage').then((m) => ({ default: m.LoginPage })))
const Settings = lazy(() => import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const System = lazy(() => import('../features/system/SystemPage').then((m) => ({ default: m.SystemPage })))
const Leads = lazy(() => import('../features/crm/LeadsPage').then((m) => ({ default: m.LeadsPage })))
const Lead = lazy(() => import('../features/crm/LeadPage').then((m) => ({ default: m.LeadPage })))
const LeadForm = lazy(() => import('../features/crm/LeadFormPage').then((m) => ({ default: m.LeadFormPage })))
const FollowUps = lazy(() => import('../features/crm/FollowUpsPage').then((m) => ({ default: m.FollowUpsPage })))
const ChangePassword = lazy(() => import('../features/auth/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })))

const DesignLibrary = lazy(() => import('../features/design-library/DesignLibraryPage').then((m) => ({ default: m.DesignLibraryPage })))

/** The Design library (task D.1): its own chunk, loaded when opened. */
export function DesignLibraryRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DesignLibrary />
    </Suspense>
  )
}

/** The component showcase; the shell stays visible while it loads. */
export function UiKitRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UiKit />
    </Suspense>
  )
}

/** Settings (task 0.7): its own chunk, loaded when opened. */
export function SettingsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings />
    </Suspense>
  )
}

/** System (task 0.12, Super Admin only): its own chunk, loaded when opened. */
export function SystemRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <System />
    </Suspense>
  )
}

/** Leads (task 1.2): list, one lead, and the add/edit form, each loaded when opened. */
export function LeadsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Leads />
    </Suspense>
  )
}

export function LeadRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Lead />
    </Suspense>
  )
}

export function LeadFormRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LeadForm />
    </Suspense>
  )
}

/** My follow-ups (task 1.3). */
export function FollowUpsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FollowUps />
    </Suspense>
  )
}

/** The sign-in page. */
export function LoginRoute() {
  return (
    <Suspense fallback={null}>
      <Login />
    </Suspense>
  )
}

/** Choose a new password (required at first sign-in). */
export function ChangePasswordRoute() {
  return (
    <Suspense fallback={null}>
      <ChangePassword />
    </Suspense>
  )
}

/** The first-time setup wizard (used once per install). */
export function SetupRoute() {
  return (
    <Suspense fallback={null}>
      <Setup />
    </Suspense>
  )
}

/** Customers (task 1.4): list, Customer 360, the add/edit form and the convert-a-lead form, each loaded when opened. */
const Customers = lazy(() => import('../features/crm/CustomersPage').then((m) => ({ default: m.CustomersPage })))
const Customer = lazy(() => import('../features/crm/CustomerPage').then((m) => ({ default: m.CustomerPage })))
const CustomerForm = lazy(() => import('../features/crm/CustomerFormPage').then((m) => ({ default: m.CustomerFormPage })))
const ConvertLead = lazy(() => import('../features/crm/CustomerFormPage').then((m) => ({ default: m.ConvertLeadPage })))

export function CustomersRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customers />
    </Suspense>
  )
}

export function CustomerRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customer />
    </Suspense>
  )
}

export function CustomerFormRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CustomerForm />
    </Suspense>
  )
}

export function ConvertLeadRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ConvertLead />
    </Suspense>
  )
}

/** Products (task 1.6): list, one product, the add/edit form and the bulk price update, each loaded when opened. */
const Products = lazy(() => import('../features/catalogue/ProductsPage').then((m) => ({ default: m.ProductsPage })))
const Product = lazy(() => import('../features/catalogue/ProductPage').then((m) => ({ default: m.ProductPage })))
const ProductForm = lazy(() => import('../features/catalogue/ProductFormPage').then((m) => ({ default: m.ProductFormPage })))
const PriceUpdate = lazy(() => import('../features/catalogue/PriceUpdatePage').then((m) => ({ default: m.PriceUpdatePage })))

export function ProductsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Products />
    </Suspense>
  )
}

export function ProductRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Product />
    </Suspense>
  )
}

export function ProductFormRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductForm />
    </Suspense>
  )
}

export function PriceUpdateRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PriceUpdate />
    </Suspense>
  )
}

/** Quotations (task 1.8): list, one quotation and the editor, each loaded when opened. */
const Quotations = lazy(() => import('../features/quotations/QuotationsPage').then((m) => ({ default: m.QuotationsPage })))
const Quotation = lazy(() => import('../features/quotations/QuotationPage').then((m) => ({ default: m.QuotationPage })))
const QuotationForm = lazy(() => import('../features/quotations/QuotationFormPage').then((m) => ({ default: m.QuotationFormPage })))

export function QuotationsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Quotations />
    </Suspense>
  )
}

export function QuotationRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Quotation />
    </Suspense>
  )
}

export function QuotationFormRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <QuotationForm />
    </Suspense>
  )
}

/** Orders (task 2.2): list and one order, each loaded when opened. */
const Orders = lazy(() => import('../features/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })))
const Order = lazy(() => import('../features/orders/OrderPage').then((m) => ({ default: m.OrderPage })))

export function OrdersRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Orders />
    </Suspense>
  )
}

export function OrderRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Order />
    </Suspense>
  )
}

/** Job cards (task 2.3): list, one card and the editor, each loaded when opened. */
const JobCards = lazy(() => import('../features/job-cards/JobCardsPage').then((m) => ({ default: m.JobCardsPage })))
const JobCard = lazy(() => import('../features/job-cards/JobCardPage').then((m) => ({ default: m.JobCardPage })))
const JobCardForm = lazy(() => import('../features/job-cards/JobCardFormPage').then((m) => ({ default: m.JobCardFormPage })))

export function JobCardsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobCards />
    </Suspense>
  )
}

export function JobCardRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobCard />
    </Suspense>
  )
}

export function JobCardFormRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobCardForm />
    </Suspense>
  )
}

/** Production board (task 2.4), loaded when opened. */
const Board = lazy(() => import('../features/job-cards/BoardPage').then((m) => ({ default: m.BoardPage })))

export function BoardRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Board />
    </Suspense>
  )
}

/** Receipts (task 2.1): the list, loaded when opened. */
const Receipts = lazy(() => import('../features/receipts/ReceiptsPage').then((m) => ({ default: m.ReceiptsPage })))

export function ReceiptsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Receipts />
    </Suspense>
  )
}

/** Site designs (task D.2): list, one shop design and the walls editor, each loaded when opened. */
const SiteDesigns = lazy(() => import('../features/site-designer/SiteDesignsPage').then((m) => ({ default: m.SiteDesignsPage })))
const SiteDesign = lazy(() => import('../features/site-designer/SiteDesignPage').then((m) => ({ default: m.SiteDesignPage })))
const SiteDesignForm = lazy(() => import('../features/site-designer/SiteDesignFormPage').then((m) => ({ default: m.SiteDesignFormPage })))

export function SiteDesignsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SiteDesigns />
    </Suspense>
  )
}

export function SiteDesignRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SiteDesign />
    </Suspense>
  )
}

export function SiteDesignFormRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SiteDesignForm />
    </Suspense>
  )
}

/** The customer's 3D link (task D.9): no sign-in, outside the app shell. */
export function SharedDesignRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SharedDesign />
    </Suspense>
  )
}

/** Materials (task 3.1): list, one material with its stock ledger, and the add/edit form, each loaded when opened. */
const Materials = lazy(() => import('../features/materials/MaterialsPage').then((m) => ({ default: m.MaterialsPage })))
const MaterialPage = lazy(() => import('../features/materials/MaterialPage').then((m) => ({ default: m.MaterialPage })))
const MaterialForm = lazy(() => import('../features/materials/MaterialFormPage').then((m) => ({ default: m.MaterialFormPage })))

export function MaterialsRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Materials />
    </Suspense>
  )
}

export function MaterialRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MaterialPage />
    </Suspense>
  )
}

export function MaterialFormRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MaterialForm />
    </Suspense>
  )
}

/** Suppliers and purchase orders (task 3.2): list, one record and the add/edit form, each loaded when opened. */
const Suppliers = lazy(() => import('../features/purchase/SuppliersPage').then((m) => ({ default: m.SuppliersPage })))
const SupplierPage = lazy(() => import('../features/purchase/SupplierPage').then((m) => ({ default: m.SupplierPage })))
const SupplierForm = lazy(() => import('../features/purchase/SupplierFormPage').then((m) => ({ default: m.SupplierFormPage })))
const PurchaseOrders = lazy(() => import('../features/purchase/PurchaseOrdersPage').then((m) => ({ default: m.PurchaseOrdersPage })))
const PurchaseOrderPage = lazy(() => import('../features/purchase/PurchaseOrderPage').then((m) => ({ default: m.PurchaseOrderPage })))
const GoodsReceipts = lazy(() => import('../features/purchase/GoodsReceiptsPage').then((m) => ({ default: m.GoodsReceiptsPage })))
const GoodsReceiptPage = lazy(() => import('../features/purchase/GoodsReceiptPage').then((m) => ({ default: m.GoodsReceiptPage })))
const GoodsReceiptForm = lazy(() => import('../features/purchase/GoodsReceiptFormPage').then((m) => ({ default: m.GoodsReceiptFormPage })))
const PurchaseOrderForm = lazy(() => import('../features/purchase/PurchaseOrderFormPage').then((m) => ({ default: m.PurchaseOrderFormPage })))

const wrap = (page: ReactNode) => <Suspense fallback={<PageSkeleton />}>{page}</Suspense>

export const SuppliersRoute = () => wrap(<Suppliers />)
export const SupplierRoute = () => wrap(<SupplierPage />)
export const SupplierFormRoute = () => wrap(<SupplierForm />)
export const PurchaseOrdersRoute = () => wrap(<PurchaseOrders />)
export const PurchaseOrderRoute = () => wrap(<PurchaseOrderPage />)
export const GoodsReceiptsRoute = () => wrap(<GoodsReceipts />)
export const GoodsReceiptRoute = () => wrap(<GoodsReceiptPage />)
export const GoodsReceiptFormRoute = () => wrap(<GoodsReceiptForm />)
export const PurchaseOrderFormRoute = () => wrap(<PurchaseOrderForm />)

/** Dispatch (task 5.1): challans and installations, each loaded when opened. */
const Dispatch = lazy(() => import('../features/dispatch/DispatchPage').then((m) => ({ default: m.DispatchPage })))
const ChallanPage = lazy(() => import('../features/dispatch/ChallanPage').then((m) => ({ default: m.ChallanPage })))
const ChallanFormPage = lazy(() => import('../features/dispatch/ChallanFormPage').then((m) => ({ default: m.ChallanFormPage })))
const InstallationPage = lazy(() => import('../features/dispatch/InstallationPage').then((m) => ({ default: m.InstallationPage })))

export const DispatchRoute = () => wrap(<Dispatch />)
export const ChallanRoute = () => wrap(<ChallanPage />)
export const ChallanFormRoute = () => wrap(<ChallanFormPage />)
export const InstallationRoute = () => wrap(<InstallationPage />)

/** Invoices (task 4.1): list and one invoice (made from an order), each loaded when opened. */
const Invoices = lazy(() => import('../features/invoices/InvoicesPage').then((m) => ({ default: m.InvoicesPage })))
const InvoicePage = lazy(() => import('../features/invoices/InvoicePage').then((m) => ({ default: m.InvoicePage })))

export const InvoicesRoute = () => wrap(<Invoices />)
export const InvoiceRoute = () => wrap(<InvoicePage />)

/** Collections (task 4.2): credit notes and outstanding, each loaded when opened. */
const CreditNotes = lazy(() => import('../features/collections/CreditNotesPage').then((m) => ({ default: m.CreditNotesPage })))
const CreditNotePage = lazy(() => import('../features/collections/CreditNotePage').then((m) => ({ default: m.CreditNotePage })))
const Outstanding = lazy(() => import('../features/collections/OutstandingPage').then((m) => ({ default: m.OutstandingPage })))

export const CreditNotesRoute = () => wrap(<CreditNotes />)
export const CreditNoteRoute = () => wrap(<CreditNotePage />)
export const OutstandingRoute = () => wrap(<Outstanding />)

/** Data import (task 5.3). */
const DataImport = lazy(() => import('../features/dataImport/ImportPage').then((m) => ({ default: m.ImportPage })))
export const DataImportRoute = () => wrap(<DataImport />)

/** Reports (task 5.2). */
const Reports = lazy(() => import('../features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })))
export const ReportsRoute = () => wrap(<Reports />)

/** Payables and expenses (task 4.3): each page loaded when opened. */
const SupplierBills = lazy(() => import('../features/payables/SupplierBillsPage').then((m) => ({ default: m.SupplierBillsPage })))
const SupplierBillPage = lazy(() => import('../features/payables/SupplierBillPage').then((m) => ({ default: m.SupplierBillPage })))
const SupplierBillForm = lazy(() => import('../features/payables/SupplierBillFormPage').then((m) => ({ default: m.SupplierBillFormPage })))
const SupplierPayments = lazy(() => import('../features/payables/SupplierPaymentsPage').then((m) => ({ default: m.SupplierPaymentsPage })))
const SupplierPaymentPage = lazy(() => import('../features/payables/SupplierPaymentPage').then((m) => ({ default: m.SupplierPaymentPage })))
const Payables = lazy(() => import('../features/payables/PayablesPage').then((m) => ({ default: m.PayablesPage })))
const Expenses = lazy(() => import('../features/payables/ExpensesPage').then((m) => ({ default: m.ExpensesPage })))
const ExpensePage = lazy(() => import('../features/payables/ExpensePage').then((m) => ({ default: m.ExpensePage })))
const ExpenseForm = lazy(() => import('../features/payables/ExpenseFormPage').then((m) => ({ default: m.ExpenseFormPage })))

export const SupplierBillsRoute = () => wrap(<SupplierBills />)
export const SupplierBillRoute = () => wrap(<SupplierBillPage />)
export const SupplierBillFormRoute = () => wrap(<SupplierBillForm />)
export const SupplierPaymentsRoute = () => wrap(<SupplierPayments />)
export const SupplierPaymentRoute = () => wrap(<SupplierPaymentPage />)
export const PayablesRoute = () => wrap(<Payables />)
export const ExpensesRoute = () => wrap(<Expenses />)
export const ExpenseRoute = () => wrap(<ExpensePage />)
export const ExpenseFormRoute = () => wrap(<ExpenseForm />)

/** The dashboard (task 4.4): its own chunk with the chart library, loaded when opened. */
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))

export const DashboardRoute = () => wrap(<DashboardPage />)
