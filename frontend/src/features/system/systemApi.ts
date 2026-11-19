import { apiFetch, downloadFile } from '../../shared/api/http'
import type { Paged } from '../settings/settingsApi'

// API types for System (task 0.12, Super Admin only). Same shapes as Application/SystemAdmin.

export interface CompanyOption {
  id: number
  name: string
  isActive: boolean
}

export interface UserOption {
  id: number
  name: string
  companyId: number | null
  isSuperAdmin: boolean
}

export interface RecordType {
  key: string
  name: string
  module: string
}

export interface AuditOptions {
  companies: CompanyOption[]
  users: UserOption[]
  modules: string[]
  recordTypes: RecordType[]
}

export type AuditAction = 'Created' | 'Updated' | 'Deleted'

export interface AuditRow {
  id: number
  occurredAtUtc: string
  userId: number | null
  userName: string
  companyId: number | null
  companyName: string | null
  module: string
  recordType: string
  recordTypeName: string
  recordId: string
  action: AuditAction
  fields: string[]
}

export interface AuditChange {
  field: string
  label: string
  old: string | null
  new: string | null
}

export interface AuditDetail {
  row: AuditRow
  changes: AuditChange[]
}

// A type (not an interface) so the list kit can store it.
export type AuditFilters = {
  companyId: string
  userId: string
  module: string
  recordType: string
  recordId: string
  action: string
  from: string
  to: string
  search: string
}

export const EMPTY_AUDIT_FILTERS: AuditFilters = { companyId: '', userId: '', module: '', recordType: '', recordId: '', action: '', from: '', to: '', search: '' }

export interface ErrorRow {
  id: number
  occurredAtUtc: string
  userId: number | null
  userName: string | null
  companyId: number | null
  companyName: string | null
  method: string
  path: string
  statusCode: number
  errorType: string
  message: string
  traceId: string
}

export interface ErrorDetail {
  row: ErrorRow
  details: string
}

export interface ModuleSwitch {
  key: string
  name: string
  description: string
  screens: string[]
  isOn: boolean
  changedAtUtc: string | null
  changedBy: string | null
}

export interface SystemInfo {
  appVersion: string
  runtime: string
  operatingSystem: string
  environment: string
  databaseType: string
  databaseVersion: string | null
  databaseName: string | null
  lastMigration: string | null
  appliedMigrations: number
  pendingMigrations: string[]
  serverTimeUtc: string
  startedAtUtc: string
  companies: number
  activeUsers: number
}

export const SYSTEM_KEY = ['system'] as const
export const AUDIT_KEY = [...SYSTEM_KEY, 'audit'] as const
export const ERRORS_KEY = [...SYSTEM_KEY, 'errors'] as const
export const MODULES_KEY = [...SYSTEM_KEY, 'modules'] as const

/** Only the filled-in values go on the address. */
function query(values: Record<string, string | number>): string {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    const text = String(value).trim()
    if (text) q.set(key, text)
  }
  return q.toString()
}

export const getCompanies = (signal?: AbortSignal) => apiFetch<CompanyOption[]>('/api/system/companies', { signal })

export const getAuditOptions = (signal?: AbortSignal) => apiFetch<AuditOptions>('/api/system/audit/options', { signal })

export function getAudit(params: { page: number; pageSize: number; sort: string; filters: AuditFilters }, signal?: AbortSignal) {
  const { page, pageSize, sort, filters } = params
  return apiFetch<Paged<AuditRow>>(`/api/system/audit?${query({ page, pageSize, sort, ...filters })}`, { signal })
}

/** Excel file of the audit log as filtered on screen; `columns` = the server's column keys in screen order. */
export function exportAudit(sort: string, filters: AuditFilters, columns: string[]) {
  return downloadFile(`/api/system/audit/export?${query({ sort, ...filters, columns: columns.join(',') })}`)
}

export const getAuditEntry = (id: number, signal?: AbortSignal) => apiFetch<AuditDetail>(`/api/system/audit/${id}`, { signal })

export function getErrors(params: { page: number; pageSize: number; search: string; from: string; to: string }, signal?: AbortSignal) {
  return apiFetch<Paged<ErrorRow>>(`/api/system/errors?${query(params)}`, { signal })
}

export const getError = (id: number, signal?: AbortSignal) => apiFetch<ErrorDetail>(`/api/system/errors/${id}`, { signal })

export const getModules = (companyId: number | null, signal?: AbortSignal) =>
  apiFetch<ModuleSwitch[]>(`/api/system/modules?${query({ companyId: companyId ?? '' })}`, { signal })

export const setModule = (companyId: number | null, key: string, isOn: boolean) =>
  apiFetch<ModuleSwitch>(`/api/system/modules/${encodeURIComponent(key)}?${query({ companyId: companyId ?? '' })}`, { method: 'PUT', body: { isOn } })

export const getSystemInfo = (signal?: AbortSignal) => apiFetch<SystemInfo>('/api/system/info', { signal })
