import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { Paged } from '../settings/settingsApi'

// API types for Job cards (task 2.3). Same shapes as Application/Production/JobCardContracts.cs.

export type JobCardStatus = 'Open' | 'InProduction' | 'QC' | 'Packed' | 'Done' | 'OnHold' | 'Rework'

export interface JobCardListItem {
  id: number
  number: string
  title: string
  orderId: number
  orderNumber: string
  customerName: string
  targetDate: string
  status: JobCardStatus
}

export interface JobCardComponent {
  name: string
  size: string | null
  quantity: number
  material: string | null
  finish: string | null
  notes: string | null
}

export interface JobCard {
  id: number
  number: string
  title: string
  orderId: number
  orderNumber: string
  orderStatus: string
  customerId: number
  customerName: string
  showroom: string | null
  targetDate: string
  notes: string | null
  status: JobCardStatus
  assignedTo: string | null
  components: JobCardComponent[]
  stages: { name: string; plannedDays: number }[]
  createdAtUtc: string
  createdBy: string | null
  canEdit: boolean
  canDelete: boolean
  version: number
}

export interface JobCardOptions {
  statuses: { key: JobCardStatus; name: string; isOpen: boolean }[]
}

export interface JobCardListQuery {
  sort: string
  search: string
  /** A status key or "all". */
  status: string
  orderId?: string
}

export interface JobCardInput {
  title: string
  targetDate: string
  notes: string | null
  components: JobCardComponent[]
}

export const JOB_CARDS_KEY = ['job-cards'] as const
export const JOB_CARD_OPTIONS_KEY = ['job-cards', 'options'] as const
export const jobCardKey = (id: number) => ['job-cards', 'one', id] as const

export const getJobCards = (q: JobCardListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<JobCardListItem>>(`/api/job-cards?${queryString({ ...q })}`, { signal })
export const exportJobCards = (q: JobCardListQuery, columns: string[]) =>
  downloadFile(`/api/job-cards/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getJobCardOptions = (signal?: AbortSignal) => apiFetch<JobCardOptions>('/api/job-cards/options', { signal })
export const getJobCardDefaults = (orderId: number, signal?: AbortSignal) => apiFetch<{ targetDate: string }>(`/api/job-cards/defaults?orderId=${orderId}`, { signal })
export const getJobCard = (id: number, signal?: AbortSignal) => apiFetch<JobCard>(`/api/job-cards/${id}`, { signal })
export const createJobCard = (orderId: number, input: JobCardInput) => apiFetch<JobCard>('/api/job-cards', { body: { orderId, ...input } })
export const updateJobCard = (id: number, input: JobCardInput, version: number) =>
  apiFetch<JobCard>(`/api/job-cards/${id}`, { method: 'PUT', body: { ...input, version } })
export const deleteJobCard = (id: number, version: number) => apiFetch<void>(`/api/job-cards/${id}?version=${version}`, { method: 'DELETE' })
export const downloadJobCardPdf = (id: number) => downloadFile(`/api/job-cards/${id}/pdf`)

/** Status → badge colour (design §5.4). */
export const JOB_CARD_BADGE: Record<JobCardStatus, BadgeVariant> = {
  Open: 'accent',
  InProduction: 'accent',
  QC: 'accent',
  Packed: 'ok',
  Done: 'ok',
  OnHold: 'warn',
  Rework: 'bad',
}

/** The name Settings → Workflow gives a status (the key while the options load). */
export const jobCardStatusName = (options: JobCardOptions | undefined, key: string): string => options?.statuses.find((s) => s.key === key)?.name ?? key
