import { apiFetch, downloadFile } from '../../shared/api/http'
import type { Paged } from '../settings/settingsApi'
import type { FileCheck } from './releaseFiles'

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

/** One company's user limit (task K.7); maxActiveUsers null = no limit. */
export interface UserLimit {
  companyId: number
  company: string
  activeUsers: number
  maxActiveUsers: number | null
  version: number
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
  files: FileCheck | null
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

/** Where the audit log is read: System (Super Admin, every company) or Settings (task 5.8, own company only). */
export type AuditApi = '/api/system/audit' | '/api/audit'

export const getAuditOptions = (base: AuditApi, signal?: AbortSignal) => apiFetch<AuditOptions>(`${base}/options`, { signal })

export function getAudit(base: AuditApi, params: { page: number; pageSize: number; sort: string; filters: AuditFilters }, signal?: AbortSignal) {
  const { page, pageSize, sort, filters } = params
  return apiFetch<Paged<AuditRow>>(`${base}?${query({ page, pageSize, sort, ...filters })}`, { signal })
}

/** Excel file of the audit log as filtered on screen; `columns` = the server's column keys in screen order. */
export function exportAudit(base: AuditApi, sort: string, filters: AuditFilters, columns: string[]) {
  return downloadFile(`${base}/export?${query({ sort, ...filters, columns: columns.join(',') })}`)
}

export const getAuditEntry = (base: AuditApi, id: number, signal?: AbortSignal) => apiFetch<AuditDetail>(`${base}/${id}`, { signal })

export function getErrors(params: { page: number; pageSize: number; search: string; from: string; to: string }, signal?: AbortSignal) {
  return apiFetch<Paged<ErrorRow>>(`/api/system/errors?${query(params)}`, { signal })
}

export const getError = (id: number, signal?: AbortSignal) => apiFetch<ErrorDetail>(`/api/system/errors/${id}`, { signal })

export const getModules = (companyId: number | null, signal?: AbortSignal) =>
  apiFetch<ModuleSwitch[]>(`/api/system/modules?${query({ companyId: companyId ?? '' })}`, { signal })

export const setModule = (companyId: number | null, key: string, isOn: boolean) =>
  apiFetch<ModuleSwitch>(`/api/system/modules/${encodeURIComponent(key)}?${query({ companyId: companyId ?? '' })}`, { method: 'PUT', body: { isOn } })

export const getUserLimits = (signal?: AbortSignal) => apiFetch<UserLimit[]>('/api/system/user-limits', { signal })

export const setUserLimit = (companyId: number, input: { maxActiveUsers: number | null; version: number }) =>
  apiFetch<UserLimit>(`/api/system/user-limits/${companyId}`, { method: 'PUT', body: input })

export const getSystemInfo = (signal?: AbortSignal) => apiFetch<SystemInfo>('/api/system/info', { signal })
