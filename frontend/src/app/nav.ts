import type { LucideIcon } from 'lucide-react'
import { can, SCREENS, type Permissions } from '../features/auth/permissions'
import {
  Box,
  Palette,
  Boxes,
  FileUp,
  CalendarClock,
  ChartColumn,
  ClipboardList,
  FileMinus,
  FileText,
  HandCoins,
  Landmark,
  IndianRupee,
  LayoutDashboard,
  Package,
  PackageCheck,
  PackagePlus,
  Receipt,
  Scale,
  ReceiptIndianRupee,
  Settings,
  ShieldCheck,
  ShoppingCart,
  SquareKanban,
  Store,
  Truck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react'

export interface NavItem {
  path: string
  label: string
  icon: LucideIcon
  /** One line for the page header. */
  description: string
  /** Build plan task that delivers this module (docs/04-build-plan.md). */
  task: string
  /**
   * Permission screens behind this menu item (Application/Permissions.cs). The item shows when the user may view
   * any of them (task 0.6). Settings covers its five sections.
   */
  screens?: string[]
  /** Our team's System pages: shown to the Super Admin only, who sees nothing else (decided 18 Nov 2026). */
  superAdminOnly?: boolean
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

/** Sidebar menu (design system §3 "Navigation groups"), plus Site designs from docs/06. */
export const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { path: '/', screens: [SCREENS.dashboard], label: 'Dashboard', icon: LayoutDashboard, task: '4.4', description: 'Today’s follow-ups, orders in production, late jobs and money due.' },
    ],
  },
  {
    label: 'Sales',
    items: [
      { path: '/leads', screens: [SCREENS.leads], label: 'Leads', icon: UserPlus, task: '1.2', description: 'Every enquiry, its source and the salesperson following it up.' },
      { path: '/follow-ups', screens: [SCREENS.followUps], label: 'Follow-ups', icon: CalendarClock, task: '1.3', description: 'Calls and visits due today, overdue and coming up.' },
      { path: '/customers', screens: [SCREENS.customers], label: 'Customers', icon: Users, task: '1.4', description: 'Jewellers, their showrooms, contacts and full history.' },
      { path: '/site-designs', screens: [SCREENS.siteDesigns], label: 'Site designs', icon: Box, task: 'D.2', description: 'Measure the shop, design it in 3D and quote during the visit.' },
      { path: '/design-library', screens: [SCREENS.siteDesignLibraries], label: 'Design library', icon: Palette, task: 'D.1', description: 'Colours, themes, unit types, backdrops, 3D props and extra charges for the Site designer.' },
      { path: '/quotations', screens: [SCREENS.quotations], label: 'Quotations', icon: FileText, task: '1.8', description: 'Quotes with versions, discounts, GST and sending on WhatsApp.' },
      { path: '/orders', screens: [SCREENS.orders], label: 'Orders', icon: ShoppingCart, task: '2.2', description: 'Confirmed orders, advances and promised delivery dates.' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { path: '/job-cards', screens: [SCREENS.jobCards], label: 'Job cards', icon: ClipboardList, task: '2.3', description: 'Workshop copies with every component, size and finish.' },
      { path: '/production', screens: [SCREENS.productionBoard], label: 'Production board', icon: SquareKanban, task: '2.4', description: 'Every job by stage, with late jobs flagged.' },
      { path: '/materials', screens: [SCREENS.materials], label: 'Materials', icon: Boxes, task: '3.1', description: 'Stock on hand, the stock ledger and low-stock alerts.' },
      { path: '/suppliers', screens: [SCREENS.suppliers], label: 'Suppliers', icon: Store, task: '3.2', description: 'The people you buy materials from.' },
      { path: '/purchase-orders', screens: [SCREENS.purchaseOrders], label: 'Purchase orders', icon: PackagePlus, task: '3.2', description: 'Orders to suppliers, with approval limits.' },
      { path: '/goods-receipts', screens: [SCREENS.goodsReceipts], label: 'Goods receipts', icon: PackageCheck, task: '3.3', description: 'Material received against purchase orders.' },
      { path: '/dispatch', screens: [SCREENS.dispatch], label: 'Dispatch', icon: Truck, task: '5.1', description: 'Packing, delivery challans and installation visits.' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { path: '/invoices', screens: [SCREENS.invoices], label: 'Invoices', icon: ReceiptIndianRupee, task: '4.1', description: 'GST tax invoices with HSN summary and UPI QR.' },
      { path: '/receipts', screens: [SCREENS.receipts], label: 'Receipts', icon: IndianRupee, task: '2.1', description: 'Advances and payments received from customers.' },
      { path: '/credit-notes', screens: [SCREENS.creditNotes], label: 'Credit notes', icon: FileMinus, task: '4.2', description: 'Amounts credited back on raised invoices.' },
      { path: '/outstanding', screens: [SCREENS.outstanding], label: 'Outstanding', icon: Wallet, task: '4.2', description: 'Money due by customer, with ageing and reminders.' },
      { path: '/supplier-bills', screens: [SCREENS.supplierBills], label: 'Supplier bills', icon: Receipt, task: '4.3', description: 'Bills from suppliers and what we owe.' },
      { path: '/supplier-payments', screens: [SCREENS.supplierPayments], label: 'Supplier payments', icon: Landmark, task: '4.3', description: 'Money paid to suppliers, set against their bills.' },
      { path: '/payables', screens: [SCREENS.payables], label: 'Payables', icon: Scale, task: '4.3', description: 'Money owed to suppliers, with ageing.' },
      { path: '/expenses', screens: [SCREENS.expenses], label: 'Expenses', icon: HandCoins, task: '4.3', description: 'Day-to-day business expenses.' },
    ],
  },
  {
    label: 'Catalogue',
    items: [
      { path: '/products', screens: [SCREENS.products], label: 'Products', icon: Package, task: '1.6', description: 'Busts, trays, stands and boxes with sizes, finishes and prices.' },
    ],
  },
  {
    label: 'Insights',
    items: [{ path: '/reports', screens: [SCREENS.reports], label: 'Reports', icon: ChartColumn, task: '5.2', description: 'Sales, pipeline, production, stock and outstanding reports.' }],
  },
  {
    label: 'Admin',
    items: [
      { path: '/settings', screens: [SCREENS.settingsCompany, SCREENS.settingsUsers, SCREENS.settingsNumbering, SCREENS.settingsMasters, SCREENS.settingsWorkflow, SCREENS.auditLog], label: 'Settings', icon: Settings, task: '0.7', description: 'Company, users, roles, numbering, tax and every list.' },
      { path: '/import', screens: [SCREENS.dataImport], label: 'Data import', icon: FileUp, task: '5.3', description: 'Bring customers, products, materials and opening stock in from Excel.' },
      { path: '/system', label: 'System', icon: ShieldCheck, task: '0.12', description: 'Audit log, errors, feature switches and system info.', superAdminOnly: true },
    ],
  },
]

/** Can this user open the menu item? Super Admin: System pages only. Others: view on any of its screens. */
export function canOpen(item: Pick<NavItem, 'screens' | 'superAdminOnly'>, permissions: Permissions | undefined): boolean {
  if (!permissions) return false
  if (permissions.isSuperAdmin) return item.superAdminOnly === true
  if (item.superAdminOnly) return false
  return (item.screens ?? []).some((screen) => can(permissions, screen))
}

export const ALL_NAV_ITEMS: Array<NavItem & { group: string }> = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })))
