import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { Paged } from '../settings/settingsApi'

// API types for Leads (task 1.2). Same shapes as Application/Crm/LeadContracts.cs.

export type LeadStatus = 'New' | 'Contacted' | 'RequirementTaken' | 'Quoted' | 'Won' | 'Lost' | 'OnHold'

export interface LeadListItem {
  id: number
  number: string
  createdAtUtc: string
  businessName: string
  contactName: string
  mobile: string
  city: string | null
  source: string | null
  assignedTo: string | null
  status: LeadStatus
  nextFollowUpDate: string | null
}

export interface Lead {
  id: number
  number: string
  sourceId: number
  source: string | null
  businessName: string
  contactName: string
  mobile: string
  email: string | null
  city: string | null
  stateCode: string
  assignedToId: number
  assignedTo: string | null
  notes: string | null
  status: LeadStatus
  lostReasonId: number | null
  lostReason: string | null
  nextFollowUpDate: string | null
  createdAtUtc: string
  createdBy: string | null
  canEdit: boolean
  canDelete: boolean
  customerId: number | null
  customerCode: string | null
  customerName: string | null
  canConvert: boolean
  version: number
}

export interface LeadInput {
  sourceId: number
  businessName: string
  contactName: string
  mobile: string
  email: string | null
  city: string | null
  stateCode: string
  assignedToId: number | null
  notes: string | null
  nextFollowUpDate: string | null
  version: number | null
}

export interface Option {
  id: number
  name: string
}

export interface StatusOption {
  key: LeadStatus
  name: string
  isOpen: boolean
  canSetByHand: boolean
}

export interface LeadOptions {
  sources: Option[]
  lostReasons: Option[]
  people: Option[]
  statuses: StatusOption[]
  canAssign: boolean
  followUpRequired: boolean
  defaultStateCode: string | null
}

export interface DuplicateLead {
  id: number
  number: string
  businessName: string
  assignedTo: string | null
  status: string
  canOpen: boolean
}

export interface LeadListQuery {
  sort: string
  search: string
  /** A status key, "open" or "all". */
  status: string
  sourceId: string
  assignedToId: string
}

export const LEADS_KEY = ['leads'] as const
export const LEAD_OPTIONS_KEY = ['leads', 'options'] as const
export const leadKey = (id: number) => ['leads', 'one', id] as const

export const getLeads = (q: LeadListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<LeadListItem>>(`/api/leads?${queryString({ ...q })}`, { signal })

/** Excel file of the list as filtered on screen; `columns` = the server's column keys in screen order. */
export const exportLeads = (q: LeadListQuery, columns: string[]) =>
  downloadFile(`/api/leads/export?${queryString({ ...q, columns: columns.join(',') })}`)

export const getLeadOptions = (signal?: AbortSignal) => apiFetch<LeadOptions>('/api/leads/options', { signal })
export const getLead = (id: number, signal?: AbortSignal) => apiFetch<Lead>(`/api/leads/${id}`, { signal })
export const createLead = (input: LeadInput) => apiFetch<Lead>('/api/leads', { body: input })
export const updateLead = (id: number, input: LeadInput) => apiFetch<Lead>(`/api/leads/${id}`, { method: 'PUT', body: input })
export const deleteLead = (id: number) => apiFetch<void>(`/api/leads/${id}`, { method: 'DELETE' })
export const changeLeadStatus = (id: number, input: { status: LeadStatus; lostReasonId: number | null; nextFollowUpDate: string | null; version: number }) =>
  apiFetch<Lead>(`/api/leads/${id}/status`, { body: input })
export const findLeadsByMobile = (mobile: string, exceptId: number | null) =>
  apiFetch<DuplicateLead[]>(`/api/leads/by-mobile?${queryString({ mobile, exceptId })}`)

/** Status → badge colour (design §5.4). */
export const STATUS_BADGE: Record<LeadStatus, BadgeVariant> = {
  New: 'neutral',
  Contacted: 'accent',
  RequirementTaken: 'accent',
  Quoted: 'accent',
  Won: 'ok',
  Lost: 'bad',
  OnHold: 'neutral',
}

/** The name Settings → Workflow gives a status (the key while the options load). */
export function statusName(options: LeadOptions | undefined, key: string): string {
  return options?.statuses.find((s) => s.key === key)?.name ?? key
}

/** Today in India as yyyy-MM-dd (the API's DateOnly format). */
export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)
}
