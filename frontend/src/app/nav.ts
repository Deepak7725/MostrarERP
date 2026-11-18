import type { LucideIcon } from 'lucide-react'
import {
  Box,
  Boxes,
  CalendarClock,
  ChartColumn,
  ClipboardList,
  FileText,
  Globe,
  HandCoins,
  IndianRupee,
  LayoutDashboard,
  Package,
  PackageCheck,
  PackagePlus,
  Receipt,
  ReceiptIndianRupee,
  Settings,
  ShieldCheck,
  ShoppingCart,
  SquareKanban,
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
  /** Super Admin only (hidden for client roles). Real permission checks arrive in task 0.6. */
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
      { path: '/', label: 'Dashboard', icon: LayoutDashboard, task: '4.4', description: 'Today’s follow-ups, orders in production, late jobs and money due.' },
    ],
  },
  {
    label: 'Sales',
    items: [
      { path: '/leads', label: 'Leads', icon: UserPlus, task: '1.2', description: 'Every enquiry, its source and the salesperson following it up.' },
      { path: '/follow-ups', label: 'Follow-ups', icon: CalendarClock, task: '1.3', description: 'Calls and visits due today, overdue and coming up.' },
      { path: '/customers', label: 'Customers', icon: Users, task: '1.4', description: 'Jewellers, their showrooms, contacts and full history.' },
      { path: '/site-designs', label: 'Site designs', icon: Box, task: 'D.2', description: 'Measure the shop, design it in 3D and quote during the visit.' },
      { path: '/quotations', label: 'Quotations', icon: FileText, task: '1.8', description: 'Quotes with versions, discounts, GST and sending on WhatsApp.' },
      { path: '/orders', label: 'Orders', icon: ShoppingCart, task: '2.2', description: 'Confirmed orders, advances and promised delivery dates.' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { path: '/job-cards', label: 'Job cards', icon: ClipboardList, task: '2.3', description: 'Workshop copies with every component, size and finish.' },
      { path: '/production', label: 'Production board', icon: SquareKanban, task: '2.4', description: 'Every job by stage, with late jobs flagged.' },
      { path: '/materials', label: 'Materials', icon: Boxes, task: '3.1', description: 'Stock on hand, the stock ledger and low-stock alerts.' },
      { path: '/purchase-orders', label: 'Purchase orders', icon: PackagePlus, task: '3.2', description: 'Orders to suppliers, with approval limits.' },
      { path: '/goods-receipts', label: 'Goods receipts', icon: PackageCheck, task: '3.3', description: 'Material received against purchase orders.' },
      { path: '/dispatch', label: 'Dispatch', icon: Truck, task: '5.1', description: 'Packing, delivery challans and installation visits.' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { path: '/invoices', label: 'Invoices', icon: ReceiptIndianRupee, task: '4.1', description: 'GST tax invoices with HSN summary and UPI QR.' },
      { path: '/receipts', label: 'Receipts', icon: IndianRupee, task: '2.1', description: 'Advances and payments received from customers.' },
      { path: '/outstanding', label: 'Outstanding', icon: Wallet, task: '4.2', description: 'Money due by customer, with ageing and reminders.' },
      { path: '/supplier-bills', label: 'Supplier bills', icon: Receipt, task: '4.3', description: 'Bills from suppliers and what we owe.' },
      { path: '/expenses', label: 'Expenses', icon: HandCoins, task: '4.3', description: 'Day-to-day business expenses.' },
    ],
  },
  {
    label: 'Catalogue & website',
    items: [
      { path: '/products', label: 'Products', icon: Package, task: '1.6', description: 'Busts, trays, stands and boxes with sizes, finishes and prices.' },
      { path: '/website', label: 'Website showcase', icon: Globe, task: '1.12', description: 'Pick products and photos for mostrarpack.com and publish.' },
    ],
  },
  {
    label: 'Insights',
    items: [{ path: '/reports', label: 'Reports', icon: ChartColumn, task: '5.2', description: 'Sales, pipeline, production, stock and outstanding reports.' }],
  },
  {
    label: 'Admin',
    items: [
      { path: '/settings', label: 'Settings', icon: Settings, task: '0.7', description: 'Company, users, roles, numbering, tax and every list.' },
      { path: '/system', label: 'System', icon: ShieldCheck, task: '0.12', description: 'Audit log, errors, feature switches and system info.', superAdminOnly: true },
    ],
  },
]

export const ALL_NAV_ITEMS: Array<NavItem & { group: string }> = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })))
