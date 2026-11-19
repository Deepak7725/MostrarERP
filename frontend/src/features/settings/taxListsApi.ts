import { apiFetch } from '../../shared/api/http'
import type { Paged } from './settingsApi'

// Settings → Tax and Settings → Lists (task 0.10, spec §2.6 and §2.7).
// Same shapes as Application/Settings/TaxAndListsContracts.cs.

export interface TaxRate {
  id: number
  /** For example "GST 18%". */
  name: string
  ratePercent: number
  isActive: boolean
  /** Used somewhere (an HSN code now; documents later): the % is locked and it cannot be deleted. */
  inUse: boolean
  version: number
}

export interface HsnCode {
  id: number
  code: string
  description: string
  /** SAC code (services, starts with 99). */
  isService: boolean
  defaultTaxRateId: number | null
  defaultTaxRateName: string | null
  isActive: boolean
  inUse: boolean
  version: number
}

export type RoundingRule = 'NearestRupee' | 'None'

export interface Rounding {
  rule: RoundingRule
  version: number
}

export interface MasterList {
  /** Used in the URL, for example "LeadSource". */
  key: string
  name: string
  /** One item, lower case: "lead source". */
  itemName: string
  activeCount: number
  totalCount: number
}

export interface MasterItem {
  id: number
  name: string
  code: string | null
  sortOrder: number
  isActive: boolean
  inUse: boolean
  version: number
}

export const TAX_RATES_KEY = ['settings', 'tax', 'rates'] as const
export const HSN_KEY = ['settings', 'tax', 'hsn'] as const
export const ROUNDING_KEY = ['settings', 'tax', 'rounding'] as const
export const LISTS_KEY = ['settings', 'lists'] as const

export const getTaxRates = (signal?: AbortSignal) => apiFetch<TaxRate[]>('/api/settings/tax/rates', { signal })

export const saveTaxRate = (id: number | null, input: { ratePercent: number; isActive: boolean; version: number | null }) =>
  id === null
    ? apiFetch<TaxRate>('/api/settings/tax/rates', { body: input })
    : apiFetch<TaxRate>(`/api/settings/tax/rates/${id}`, { method: 'PUT', body: input })

export const deleteTaxRate = (id: number) => apiFetch<void>(`/api/settings/tax/rates/${id}`, { method: 'DELETE' })

export function getHsnCodes(params: { page: number; pageSize: number; search: string; includeInactive: boolean }, signal?: AbortSignal) {
  const query = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize), sort: 'code' })
  if (params.search.trim()) query.set('search', params.search.trim())
  if (params.includeInactive) query.set('includeInactive', 'true')
  return apiFetch<Paged<HsnCode>>(`/api/settings/tax/hsn?${query}`, { signal })
}

export interface HsnInput {
  code: string
  description: string
  defaultTaxRateId: number | null
  isActive: boolean
  version: number | null
}

export const saveHsnCode = (id: number | null, input: HsnInput) =>
  id === null
    ? apiFetch<HsnCode>('/api/settings/tax/hsn', { body: input })
    : apiFetch<HsnCode>(`/api/settings/tax/hsn/${id}`, { method: 'PUT', body: input })

export const deleteHsnCode = (id: number) => apiFetch<void>(`/api/settings/tax/hsn/${id}`, { method: 'DELETE' })

export const getRounding = (signal?: AbortSignal) => apiFetch<Rounding>('/api/settings/tax/rounding', { signal })

export const saveRounding = (input: Rounding) => apiFetch<Rounding>('/api/settings/tax/rounding', { method: 'PUT', body: input })

export const getMasterLists = (signal?: AbortSignal) => apiFetch<MasterList[]>('/api/settings/lists', { signal })

export function getMasterItems(list: string, params: { search: string; includeInactive: boolean }, signal?: AbortSignal) {
  const query = new URLSearchParams()
  if (params.search.trim()) query.set('search', params.search.trim())
  if (params.includeInactive) query.set('includeInactive', 'true')
  return apiFetch<MasterItem[]>(`/api/settings/lists/${encodeURIComponent(list)}/items?${query}`, { signal })
}

export interface MasterItemInput {
  name: string
  code: string | null
  isActive: boolean
  version: number | null
}

export const saveMasterItem = (list: string, id: number | null, input: MasterItemInput) =>
  id === null
    ? apiFetch<MasterItem>(`/api/settings/lists/${encodeURIComponent(list)}/items`, { body: input })
    : apiFetch<MasterItem>(`/api/settings/lists/${encodeURIComponent(list)}/items/${id}`, { method: 'PUT', body: input })

export const deleteMasterItem = (list: string, id: number) =>
  apiFetch<void>(`/api/settings/lists/${encodeURIComponent(list)}/items/${id}`, { method: 'DELETE' })

export const moveMasterItem = (list: string, id: number, direction: 'up' | 'down', includeInactive: boolean) =>
  apiFetch<MasterItem[]>(`/api/settings/lists/${encodeURIComponent(list)}/items/${id}/move`, { body: { direction, includeInactive } })

/** "7113 19" → "711319"; null unless 4, 6 or 8 digits (same rule as Domain/Masters HsnCode.NormalizeCode). */
export function normalizeHsn(raw: string): string | null {
  const digits = raw.replace(/ /g, '')
  return /^(\d{4}|\d{6}|\d{8})$/.test(digits) ? digits : null
}

/** "18" → 18; null unless 0–100 with at most two decimals. */
export function parseRate(raw: string): number | null {
  const text = raw.trim()
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return null
  const value = Number(text)
  return value <= 100 ? value : null
}
