import type { ReactNode } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { AppShell } from './shell/AppShell'
import type { RouteHandle } from './shell/TopBar'
import { ALL_PAGES } from './nav'
import { ChangePartyRoute, CopyCounterRoute, DataImportRoute, JoinCountersRoute, ReadyCountersRoute, BoardRoute, ChallanFormRoute, ChallanRoute, DispatchRoute, InstallationRoute, DashboardRoute, ExpenseFormRoute, ExpenseRoute, ExpensesRoute, PayablesRoute, SupplierBillFormRoute, SupplierBillRoute, SupplierBillsRoute, SupplierPaymentRoute, SupplierPaymentsRoute, ChangePasswordRoute, ConvertLeadRoute, CreditNoteRoute, CreditNotesRoute, DesignLibraryRoute, CustomerFormRoute, CustomerRoute, CustomersRoute, FollowUpsRoute, JobCardFormRoute, JobCardRoute, JobCardsRoute, LeadFormRoute, LeadRoute, LeadsRoute, LoginRoute, GoodsReceiptFormRoute, GoodsReceiptRoute, GoodsReceiptsRoute, InvoiceRoute, InvoicesRoute, MaterialFormRoute, MaterialRoute, MaterialsRoute, OrderRoute, OrdersRoute, OutstandingRoute, PriceUpdateRoute, ProductFormRoute, ProductRoute, ProductsRoute, PurchaseOrderFormRoute, PurchaseOrderRoute, PurchaseOrdersRoute, QuotationFormRoute, ReceiptsRoute, SharedDesignRoute, QuotationRoute, QuotationsRoute, ReportsRoute, SettingsRoute, SetupRoute, SiteDesignFormRoute, SiteDesignRoute, SiteDesignsRoute, SupplierFormRoute, SupplierRoute, SuppliersRoute, SystemRoute, UiKitRoute } from './lazyPages'
import { AuthGate } from '../features/auth/AuthGate'
import { ScreenGate } from '../features/auth/ScreenGate'
import { CrashPage } from '../features/coming-soon/CrashPage'
import { NotFoundPage } from '../features/coming-soon/NotFoundPage'
import { SetupGate } from '../features/setup/SetupGate'

// Every page of the menu has its route here, by its address in nav.ts. Each page sits behind its permission
// (task 0.6): people without View see "You don't have access to this page".
const moduleRoutes: RouteObject[] = ALL_PAGES.map((item) => {
  const handle: RouteHandle = item.path === '/' ? {} : { crumbs: [item.group, item.label] }
  const page =
    item.path === '/' ? <DashboardRoute />
    : item.path === '/settings' ? <SettingsRoute />
    : item.path === '/system' ? <SystemRoute />
    : item.path === '/follow-ups' ? <FollowUpsRoute />
    : item.path === '/design-library' ? <DesignLibraryRoute />
    : item.path === '/receipts' ? <ReceiptsRoute />
    : item.path === '/outstanding' ? <OutstandingRoute />
    : item.path === '/production' ? <BoardRoute />
    : item.path === '/payables' ? <PayablesRoute />
    : item.path === '/reports' ? <ReportsRoute />
    : item.path === '/import' ? <DataImportRoute />
    : null // lists have their own routes below
  const element = <ScreenGate item={item}>{page}</ScreenGate>
  if (item.path === '/') return { index: true, element, handle }
  // Leads (task 1.2): list, add, one lead, edit.
  if (item.path === '/leads') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'leads',
      children: [
        { index: true, element: gate(<LeadsRoute />), handle },
        { path: 'new', element: gate(<LeadFormRoute />), handle: { crumbs: [item.group, item.label, 'Add'] } satisfies RouteHandle },
        { path: ':id', element: gate(<LeadRoute />), handle },
        { path: ':id/edit', element: gate(<LeadFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
        { path: ':id/convert', element: gate(<ConvertLeadRoute />), handle: { crumbs: [item.group, item.label, 'Convert to customer'] } satisfies RouteHandle },
      ],
    }
  }
  // Customers (task 1.4): list, add, Customer 360, edit.
  if (item.path === '/customers') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'customers',
      children: [
        { index: true, element: gate(<CustomersRoute />), handle },
        { path: 'new', element: gate(<CustomerFormRoute />), handle: { crumbs: [item.group, item.label, 'Add'] } satisfies RouteHandle },
        { path: ':id', element: gate(<CustomerRoute />), handle },
        { path: ':id/edit', element: gate(<CustomerFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Materials (task 3.1): list, add, one material with its ledger, edit.
  if (item.path === '/materials') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'materials',
      children: [
        { index: true, element: gate(<MaterialsRoute />), handle },
        { path: 'new', element: gate(<MaterialFormRoute />), handle: { crumbs: [item.group, item.label, 'Add'] } satisfies RouteHandle },
        { path: ':id', element: gate(<MaterialRoute />), handle },
        { path: ':id/edit', element: gate(<MaterialFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Suppliers and purchase orders (task 3.2): list, add, one record, edit.
  if (item.path === '/suppliers' || item.path === '/purchase-orders') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    const orders = item.path === '/purchase-orders'
    return {
      path: orders ? 'purchase-orders' : 'suppliers',
      children: [
        { index: true, element: gate(orders ? <PurchaseOrdersRoute /> : <SuppliersRoute />), handle },
        { path: 'new', element: gate(orders ? <PurchaseOrderFormRoute /> : <SupplierFormRoute />), handle: { crumbs: [item.group, item.label, 'Add'] } satisfies RouteHandle },
        { path: ':id', element: gate(orders ? <PurchaseOrderRoute /> : <SupplierRoute />), handle },
        { path: ':id/edit', element: gate(orders ? <PurchaseOrderFormRoute /> : <SupplierFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Goods receipts (task 3.3): list, new (optionally from a purchase order), one receipt, edit a Draft.
  if (item.path === '/goods-receipts') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'goods-receipts',
      children: [
        { index: true, element: gate(<GoodsReceiptsRoute />), handle },
        { path: 'new', element: gate(<GoodsReceiptFormRoute />), handle: { crumbs: [item.group, item.label, 'Add'] } satisfies RouteHandle },
        { path: ':id', element: gate(<GoodsReceiptRoute />), handle },
        { path: ':id/edit', element: gate(<GoodsReceiptFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Products (task 1.6): list, add, one product, edit, bulk price update.
  if (item.path === '/products') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'products',
      children: [
        { index: true, element: gate(<ProductsRoute />), handle },
        { path: 'new', element: gate(<ProductFormRoute />), handle: { crumbs: [item.group, item.label, 'Add'] } satisfies RouteHandle },
        { path: 'price-update', element: gate(<PriceUpdateRoute />), handle: { crumbs: [item.group, item.label, 'Update prices'] } satisfies RouteHandle },
        { path: ':id', element: gate(<ProductRoute />), handle },
        { path: ':id/edit', element: gate(<ProductFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Quotations (task 1.8): list, new, one quotation, edit a Draft.
  if (item.path === '/quotations') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'quotations',
      children: [
        { index: true, element: gate(<QuotationsRoute />), handle },
        { path: 'new', element: gate(<QuotationFormRoute />), handle: { crumbs: [item.group, item.label, 'New'] } satisfies RouteHandle },
        { path: ':id', element: gate(<QuotationRoute />), handle },
        { path: ':id/edit', element: gate(<QuotationFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Orders (task 2.2): list and one order (orders are made from a quotation, so there is no "new" page).
  if (item.path === '/orders') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'orders',
      children: [
        { index: true, element: gate(<OrdersRoute />), handle },
        { path: ':id', element: gate(<OrderRoute />), handle },
      ],
    }
  }
  // Dispatch (task 5.1): challans and installations (tabs), a challan (new from an order: ?orderId=), edit it, one installation.
  if (item.path === '/dispatch') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'dispatch',
      children: [
        { index: true, element: gate(<DispatchRoute />), handle },
        { path: 'challans/new', element: gate(<ChallanFormRoute />), handle: { crumbs: [item.group, item.label, 'New challan'] } satisfies RouteHandle },
        { path: 'challans/:id', element: gate(<ChallanRoute />), handle },
        { path: 'challans/:id/edit', element: gate(<ChallanFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
        { path: 'installations/:id', element: gate(<InstallationRoute />), handle },
      ],
    }
  }
  // Invoices (task 4.1): list and one invoice (made from an order with "Make invoice", so there is no "new" page).
  if (item.path === '/invoices') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'invoices',
      children: [
        { index: true, element: gate(<InvoicesRoute />), handle },
        { path: ':id', element: gate(<InvoiceRoute />), handle },
      ],
    }
  }
  // Credit notes (task 4.2): list and one credit note (made from an invoice, so there is no "new" page).
  if (item.path === '/credit-notes') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'credit-notes',
      children: [
        { index: true, element: gate(<CreditNotesRoute />), handle },
        { path: ':id', element: gate(<CreditNoteRoute />), handle },
      ],
    }
  }
  // Supplier bills (task 4.3): list, new (optionally from a goods receipt: ?grn=), one bill, edit.
  if (item.path === '/supplier-bills') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'supplier-bills',
      children: [
        { index: true, element: gate(<SupplierBillsRoute />), handle },
        { path: 'new', element: gate(<SupplierBillFormRoute />), handle: { crumbs: [item.group, item.label, 'New'] } satisfies RouteHandle },
        { path: ':id', element: gate(<SupplierBillRoute />), handle },
        { path: ':id/edit', element: gate(<SupplierBillFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Supplier payments (task 4.3): list and one payment (made with "Pay supplier", so there is no "new" page).
  if (item.path === '/supplier-payments') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'supplier-payments',
      children: [
        { index: true, element: gate(<SupplierPaymentsRoute />), handle },
        { path: ':id', element: gate(<SupplierPaymentRoute />), handle },
      ],
    }
  }
  // Expenses (task 4.3): list, add, one expense, edit.
  if (item.path === '/expenses') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'expenses',
      children: [
        { index: true, element: gate(<ExpensesRoute />), handle },
        { path: 'new', element: gate(<ExpenseFormRoute />), handle: { crumbs: [item.group, item.label, 'Add'] } satisfies RouteHandle },
        { path: ':id', element: gate(<ExpenseRoute />), handle },
        { path: ':id/edit', element: gate(<ExpenseFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Job cards (task 2.3): list, new (from an order: ?orderId=), one card, edit an Open card.
  if (item.path === '/job-cards') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'job-cards',
      children: [
        { index: true, element: gate(<JobCardsRoute />), handle },
        { path: 'new', element: gate(<JobCardFormRoute />), handle: { crumbs: [item.group, item.label, 'New'] } satisfies RouteHandle },
        { path: ':id', element: gate(<JobCardRoute />), handle },
        { path: ':id/edit', element: gate(<JobCardFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Site designs (task D.2): list, new, one design revision, edit the walls; ready-made counters and copies (K.4), counters into a shop (K.6).
  if (item.path === '/site-designs') {
    const gate = (child: ReactNode) => <ScreenGate item={item}>{child}</ScreenGate>
    return {
      path: 'site-designs',
      children: [
        { index: true, element: gate(<SiteDesignsRoute />), handle },
        { path: 'new', element: gate(<SiteDesignFormRoute />), handle: { crumbs: [item.group, item.label, 'New'] } satisfies RouteHandle },
        { path: 'counter/new', element: gate(<SiteDesignFormRoute />), handle: { crumbs: [item.group, item.label, 'New counter'] } satisfies RouteHandle },
        { path: 'ready', element: gate(<ReadyCountersRoute />), handle: { crumbs: [item.group, item.label, 'Ready-made counters'] } satisfies RouteHandle },
        { path: 'join', element: gate(<JoinCountersRoute />), handle: { crumbs: [item.group, item.label, 'Put counters in a shop'] } satisfies RouteHandle },
        { path: ':id', element: gate(<SiteDesignRoute />), handle },
        { path: ':id/copy', element: gate(<CopyCounterRoute />), handle: { crumbs: [item.group, item.label, 'Copy as new'] } satisfies RouteHandle },
        { path: ':id/customer', element: gate(<ChangePartyRoute />), handle: { crumbs: [item.group, item.label, 'Change customer'] } satisfies RouteHandle },
        { path: ':id/edit', element: gate(<SiteDesignFormRoute />), handle: { crumbs: [item.group, item.label, 'Edit'] } satisfies RouteHandle },
      ],
    }
  }
  // Design library tabs (task D.1): /design-library/colours, /design-library/backdrops …
  if (item.path === '/design-library') return { path: 'design-library/:tab?', element, handle }
  // Settings sections: /settings/company, /settings/branches …
  if (item.path === '/settings') return { path: 'settings/:section?', element, handle }
  // System sections (task 0.12): /system/audit, /system/errors …
  if (item.path === '/system') return { path: 'system/:section?', element, handle }
  return { path: item.path.slice(1), element, handle }
})

export const router = createBrowserRouter([
  // The customer's 3D link (task D.9): no sign-in and no setup check, so it never sends a customer to /login.
  { path: '/view/:token', element: <SharedDesignRoute />, errorElement: <CrashPage /> },
  {
    // Until first-time setup is done, every address leads to /setup; afterwards /setup leads home.
    element: <SetupGate />,
    errorElement: <CrashPage />,
    children: [
      { path: '/setup', element: <SetupRoute /> },
      { path: '/login', element: <LoginRoute /> },
      { path: '/change-password', element: <ChangePasswordRoute /> },
      {
        // Everything else needs a signed-in user who has chosen their own password (task 0.5).
        element: <AuthGate />,
        children: [
          {
            path: '/',
            element: <AppShell />,
            children: [
              {
                // A page that fails keeps the menu, so the person can go elsewhere.
                errorElement: <CrashPage />,
                children: [
                  ...moduleRoutes,
                  // Component showcase: not in the menu, Super Admin only (decided 18 Nov 2026).
                  {
                    path: 'ui',
                    element: (
                      <ScreenGate item={{ path: '/ui', superAdminOnly: true }}>
                        <UiKitRoute />
                      </ScreenGate>
                    ),
                    handle: { crumbs: ['Admin', 'UI kit'] } satisfies RouteHandle,
                  },
                  { path: '*', element: <NotFoundPage />, handle: { crumbs: ['Not found'] } satisfies RouteHandle },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
])
