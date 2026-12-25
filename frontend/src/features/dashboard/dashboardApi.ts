import { apiFetch } from '../../shared/api/http'

// API types for the dashboard (task 4.4). Same shapes as Application/Dashboard/DashboardContracts.cs.

export interface Slice {
  key: string
  name: string
  count: number
  value: number
}

export interface SalesMonth {
  /** First day of the month, "2026-11-01". */
  month: string
  value: number
}

/** A part is null when the person cannot open the list behind it. Numbers are in the person's data scope. */
export interface Dashboard {
  today: string
  followUps: { today: number; overdue: number } | null
  leads: { open: number; newThisMonth: number; newBySource: Slice[] } | null
  quotes: { waitingApproval: number; pipeline: Slice[] } | null
  orders: { inProduction: number; late: number; dueThisWeek: number; byStatus: Slice[]; notInvoiced: number | null; waitingAdvance: number; advanceDue: number } | null
  production: { jobs: number; late: number; columns: Slice[] } | null
  sales: { thisMonth: number; lastMonth: number; byMonth: SalesMonth[] } | null
  outstanding: { total: number; overdue: number; overdueInvoices: number } | null
  collections: number | null
  payables: { total: number; overdue: number; dueThisWeek: number; billsDueThisWeek: number } | null
  expenses: number | null
  lowStock: number | null
}

export const DASHBOARD_KEY = ['dashboard'] as const

export const getDashboard = (signal?: AbortSignal) => apiFetch<Dashboard>('/api/dashboard', { signal })

/** "2026-11-01" for today "2026-11-29": the start of this month, for the "this month" links. */
export const monthStart = (today: string) => `${today.slice(0, 8)}01`
