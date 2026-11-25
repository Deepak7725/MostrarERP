import { apiFetch } from '../../shared/api/http'

// API types for the bell (task 1.11). Same shapes as Application/Notifications/AlertContracts.cs.

export interface AlertItem {
  id: number
  kind: string
  text: string
  /** Front-end address of the record, for example "/leads/5". */
  path: string
  createdAtUtc: string
  isRead: boolean
}

export interface MyAlerts {
  unread: number
  items: AlertItem[]
}

export const ALERTS_KEY = ['alerts'] as const

export const getAlerts = (signal?: AbortSignal) => apiFetch<MyAlerts>('/api/alerts', { signal })
export const markAlertRead = (id: number) => apiFetch<void>(`/api/alerts/${id}/read`, { method: 'POST' })
export const markAllAlertsRead = () => apiFetch<void>('/api/alerts/read-all', { method: 'POST' })

/** The number on the bell: 99+ for anything bigger, nothing for zero. */
export const badgeText = (unread: number) => (unread <= 0 ? '' : unread > 99 ? '99+' : String(unread))
