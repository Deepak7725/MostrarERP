import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../../shared/api/http'

/** The columns of the permission grid (spec §2.4). */
export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export' | 'print'

export type DataScope = 'Own' | 'Branch' | 'All'

/**
 * Screen keys, the same as the API's Application/Permissions.cs. One row per screen (task 0.6).
 * Keep both lists in step.
 */
export const SCREENS = {
  dashboard: 'dashboard',
  leads: 'crm.lead',
  followUps: 'crm.followup',
  customers: 'crm.customer',
  siteDesigns: 'design.site',
  siteDesignBackdrops: 'design.backdrop',
  siteDesignLibraries: 'design.library',
  quotations: 'sales.quotation',
  orders: 'sales.order',
  jobCards: 'production.jobcard',
  productionBoard: 'production.board',
  materials: 'inventory.material',
  suppliers: 'purchase.supplier',
  purchaseOrders: 'purchase.order',
  goodsReceipts: 'purchase.receipt',
  dispatch: 'dispatch.delivery',
  invoices: 'billing.invoice',
  receipts: 'billing.receipt',
  outstanding: 'billing.outstanding',
  creditNotes: 'billing.creditnote',
  supplierBills: 'billing.supplierbill',
  supplierPayments: 'billing.supplierpayment',
  payables: 'billing.payable',
  expenses: 'billing.expense',
  products: 'catalogue.product',
  reports: 'reports',
  settingsCompany: 'settings.company',
  settingsUsers: 'settings.users',
  settingsNumbering: 'settings.numbering',
  settingsMasters: 'settings.masters',
  settingsWorkflow: 'settings.workflow',
  dataImport: 'settings.import',
  auditLog: 'settings.audit',
} as const

/** API: PermissionsView (GET /api/auth/permissions). Full access arrives already expanded. */
export interface Permissions {
  isSuperAdmin: boolean
  isFullAccess: boolean
  canSeeCost: boolean
  maxDiscountPercent: number | null
  poApprovalLimit: number | null
  screens: Partial<Record<string, { actions: PermissionAction[]; scope: DataScope }>>
  /** Screens of modules our team switched off for the company (task 0.12). Nobody can use them, the Owner too. */
  offScreens: string[]
}

export const PERMISSIONS_KEY = ['permissions'] as const

export const getPermissions = (signal?: AbortSignal) => apiFetch<Permissions>('/api/auth/permissions', { signal })

/**
 * The signed-in user's permissions. Checked again every minute and when the window gets focus,
 * so a change the Owner makes shows up without signing in again. The API checks every call anyway.
 */
export function usePermissions() {
  return useQuery({
    queryKey: PERMISSIONS_KEY,
    queryFn: ({ signal }) => getPermissions(signal),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  })
}

/** True when the permissions allow the action on the screen. */
export function can(permissions: Permissions | undefined, screen: string, action: PermissionAction = 'view'): boolean {
  return permissions?.screens[screen]?.actions.includes(action) ?? false
}

/** True when every given screen belongs to a module that is switched off. */
export function isSwitchedOff(permissions: Permissions | undefined, screens: string[] | undefined): boolean {
  return !!permissions && !!screens?.length && screens.every((s) => permissions.offScreens?.includes(s))
}

/** Where a person lands: the dashboard, or System for our Super Admin (who has no business pages). */
export function useHomePath(): string {
  const { data } = usePermissions()
  return data?.isSuperAdmin ? '/system' : '/'
}

/**
 * Hides buttons and menu items the user cannot use: `usePermission(SCREENS.leads, 'create')`.
 * Hiding is not security: the API checks again (CLAUDE.md).
 */
export function usePermission(screen: string, action: PermissionAction = 'view'): boolean {
  const { data } = usePermissions()
  return can(data, screen, action)
}

/**
 * Who does a step this person cannot, for "Waiting for Accounts" (task G.6): `who(SCREENS.receipts, 'create')`.
 * The Owner until the names are here: the Owner may do everything.
 */
export function useWho(): (screen: string, action: PermissionAction) => string {
  const { data } = useQuery({ queryKey: ['doers'], queryFn: ({ signal }) => apiFetch<Record<string, string>>('/api/auth/doers', { signal }), staleTime: 5 * 60_000 })
  return (screen, action) => data?.[`${screen}.${action}`] || 'the Owner'
}

/**
 * The right an Add or Edit page needs on top of View: ".../new" needs Create, ".../edit" and "Update prices" need Edit
 * (role test, 30 Nov 2026: a Salesperson could open the Add product form). Null for every other page.
 */
export function formAction(pathname: string): PermissionAction | null {
  const last = pathname.replace(/\/+$/, '').split('/').pop()
  return last === 'new' ? 'create' : last === 'edit' || last === 'price-update' ? 'edit' : null
}
