import type { LucideIcon } from 'lucide-react'
import { can, SCREENS, type Permissions } from '../features/auth/permissions'
import { Box, Boxes, CalendarClock, ChartColumn, FileText, IndianRupee, LayoutDashboard, Package, Settings, ShieldCheck, ShoppingCart, SquareKanban, UserPlus, Users, Wallet } from 'lucide-react'

export interface NavPage {
  path: string
  label: string
  /** What the page is for, in one line. */
  description: string
  /**
   * Permission screens behind this page (Application/Permissions.cs). The page shows when the user may view
   * any of them (task 0.6). Settings covers its five sections.
   */
  screens?: string[]
  /** Our team's System pages: shown to the Super Admin only, who sees nothing else (decided 18 Nov 2026). */
  superAdminOnly?: boolean
  /** Its sub-addresses are sections (/settings/tax), not records, so the tabs stay above them. */
  sections?: boolean
}

/** One line of the menu. More than one page: the pages are tabs above the lists (task G.7), and the item opens the first one the person may see. */
export interface NavItem {
  label: string
  icon: LucideIcon
  pages: NavPage[]
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

const one = (icon: LucideIcon, page: NavPage): NavItem => ({ label: page.label, icon, pages: [page] })

/** Sidebar menu (design system §3 "Navigation groups"). router.tsx builds the routes from it: group pages, never delete them. */
export const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      one(LayoutDashboard, { path: '/', screens: [SCREENS.dashboard], label: 'Dashboard', description: 'Today’s follow-ups, orders in production, late jobs and money due.' }),
    ],
  },
  {
    label: 'Sales',
    items: [
      one(UserPlus, { path: '/leads', screens: [SCREENS.leads], label: 'Leads', description: 'Every enquiry, its source and the salesperson following it up.' }),
      one(CalendarClock, { path: '/follow-ups', screens: [SCREENS.followUps], label: 'Follow-ups', description: 'Calls and visits due today, overdue and coming up.' }),
      one(Users, { path: '/customers', screens: [SCREENS.customers], label: 'Customers', description: 'Jewellers, their showrooms, contacts and full history.' }),
      one(Box, { path: '/site-designs', screens: [SCREENS.siteDesigns], label: 'Site designs', description: 'Measure the shop, design it in 3D and quote during the visit.' }),
      one(FileText, { path: '/quotations', screens: [SCREENS.quotations], label: 'Quotations', description: 'Quotes with versions, discounts, GST and sending on WhatsApp.' }),
      one(ShoppingCart, { path: '/orders', screens: [SCREENS.orders], label: 'Orders', description: 'Confirmed orders, advances and promised delivery dates.' }),
      {
        label: 'Catalogue',
        icon: Package,
        pages: [
          { path: '/products', screens: [SCREENS.products], label: 'Products', description: 'Busts, trays, stands and boxes with sizes, finishes and prices.' },
          { path: '/design-library', screens: [SCREENS.siteDesignLibraries], label: 'Design library', description: 'Colours, themes, unit types, backdrops, 3D props and extra charges for the Site designer.', sections: true },
        ],
      },
    ],
  },
  {
    label: 'Operations',
    items: [
      {
        label: 'Production',
        icon: SquareKanban,
        pages: [
          { path: '/production', screens: [SCREENS.productionBoard], label: 'Board', description: 'Every job by stage, with late jobs flagged.' },
          { path: '/job-cards', screens: [SCREENS.jobCards], label: 'Job cards', description: 'Workshop copies with every component, size and finish.' },
          { path: '/dispatch', screens: [SCREENS.dispatch], label: 'Dispatch', description: 'Packing, delivery challans and installation visits.' },
        ],
      },
      {
        label: 'Stock & buying',
        icon: Boxes,
        pages: [
          { path: '/materials', screens: [SCREENS.materials], label: 'Materials', description: 'Stock on hand, the stock ledger and low-stock alerts.' },
          { path: '/purchase-orders', screens: [SCREENS.purchaseOrders], label: 'Purchase orders', description: 'Orders to suppliers, with approval limits.' },
          { path: '/goods-receipts', screens: [SCREENS.goodsReceipts], label: 'Goods receipts', description: 'Material received against purchase orders.' },
          { path: '/suppliers', screens: [SCREENS.suppliers], label: 'Suppliers', description: 'The people you buy materials from.' },
        ],
      },
    ],
  },
  {
    label: 'Finance',
    items: [
      {
        label: 'Money in',
        icon: IndianRupee,
        pages: [
          { path: '/outstanding', screens: [SCREENS.outstanding], label: 'Outstanding', description: 'Money due by customer, with ageing and reminders.' },
          { path: '/invoices', screens: [SCREENS.invoices], label: 'Invoices', description: 'GST tax invoices with HSN summary and UPI QR.' },
          { path: '/receipts', screens: [SCREENS.receipts], label: 'Receipts', description: 'Advances and payments received from customers.' },
          { path: '/credit-notes', screens: [SCREENS.creditNotes], label: 'Credit notes', description: 'Amounts credited back on raised invoices.' },
        ],
      },
      {
        label: 'Money out',
        icon: Wallet,
        pages: [
          { path: '/payables', screens: [SCREENS.payables], label: 'Payables', description: 'Money owed to suppliers, with ageing.' },
          { path: '/supplier-bills', screens: [SCREENS.supplierBills], label: 'Supplier bills', description: 'Bills from suppliers and what we owe.' },
          { path: '/supplier-payments', screens: [SCREENS.supplierPayments], label: 'Supplier payments', description: 'Money paid to suppliers, set against their bills.' },
          { path: '/expenses', screens: [SCREENS.expenses], label: 'Expenses', description: 'Day-to-day business expenses.' },
        ],
      },
    ],
  },
  {
    label: 'Insights',
    items: [
      one(ChartColumn, { path: '/reports', screens: [SCREENS.reports], label: 'Reports', description: 'Sales, pipeline, production, stock and outstanding reports.' }),
    ],
  },
  {
    label: 'Admin',
    items: [
      {
        label: 'Settings',
        icon: Settings,
        pages: [
          { path: '/settings', screens: [SCREENS.settingsCompany, SCREENS.settingsUsers, SCREENS.settingsNumbering, SCREENS.settingsMasters, SCREENS.settingsWorkflow, SCREENS.auditLog], label: 'Settings', description: 'Company, users, roles, numbering, tax and every list.', sections: true },
          { path: '/import', screens: [SCREENS.dataImport], label: 'Data import', description: 'Bring customers, products, materials and opening stock in from Excel.' },
        ],
      },
      one(ShieldCheck, { path: '/system', label: 'System', description: 'Audit log, errors, feature switches, user limit and system info.', superAdminOnly: true }),
    ],
  },
]

/** Can this user open the page? Super Admin: System pages only. Others: view on any of its screens. */
export function canOpen(page: Pick<NavPage, 'screens' | 'superAdminOnly'>, permissions: Permissions | undefined): boolean {
  if (!permissions) return false
  if (permissions.isSuperAdmin) return page.superAdminOnly === true
  if (page.superAdminOnly) return false
  return (page.screens ?? []).some((screen) => can(permissions, screen))
}

/** Is this address the page itself, or a record or section under it? */
export function isUnder(page: NavPage, pathname: string): boolean {
  return pathname === page.path || (page.path !== '/' && pathname.startsWith(`${page.path}/`))
}

/** The tabs above a list: the pages of its menu item this person may open. None on a record, or when there is only one. */
export function tabsFor(pathname: string, permissions: Permissions | undefined): { label: string; pages: NavPage[] } | null {
  const at = pathname.replace(/\/+$/, '') || '/'
  const item = NAV.flatMap((g) => g.items).find((i) => i.pages.some((p) => (p.sections ? isUnder(p, at) : p.path === at)))
  const pages = item?.pages.filter((p) => canOpen(p, permissions)) ?? []
  return item && pages.length > 1 ? { label: item.label, pages } : null
}

/** Every page, with the name before its own in the top bar: Money in › Invoices, Sales › Leads. */
export const ALL_PAGES: Array<NavPage & { group: string }> = NAV.flatMap((g) =>
  g.items.flatMap((i) => i.pages.map((p) => ({ ...p, group: i.label === p.label ? g.label : i.label }))),
)

/**
 * Where a person lands: the dashboard, else the first page of the menu they may open (System for our Super Admin; Purchase orders for
 * someone who only buys). Undefined when they may open nothing.
 */
export const homePage = (permissions: Permissions | undefined) => ALL_PAGES.find((p) => canOpen(p, permissions))
