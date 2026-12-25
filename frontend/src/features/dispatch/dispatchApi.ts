import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { Paged } from '../settings/settingsApi'

// API types for Dispatch & installation (task 5.1). Same shapes as Application/Dispatch/DispatchContracts.cs.

export type ChallanStatus = 'Ready' | 'Dispatched' | 'Delivered'
export type InstallationStatus = 'Planned' | 'Done'

export interface StatusOption { key: string; name: string }

export interface ChallanListItem {
  id: number
  number: string
  challanDate: string
  customerName: string
  orderId: number
  orderNumber: string
  boxes: number
  transporter: string | null
  vehicleNumber: string | null
  status: ChallanStatus
}

/** `unit`: null on a typed part. */
export interface ChallanComponent { name: string; size: string | null; finish: string | null; quantity: number; unit: string | null }
export interface ChallanJob { jobCardId: number; number: string; title: string; status: string; components: ChallanComponent[] }

export interface Challan {
  id: number
  number: string
  challanDate: string
  orderId: number
  orderNumber: string
  customerId: number
  customerName: string
  showroomId: number | null
  deliverTo: string
  deliveryAddress: string | null
  jobs: ChallanJob[]
  packages: { boxNumber: number; contents: string }[]
  transporter: string | null
  vehicleNumber: string | null
  lrNumber: string | null
  driverPhone: string | null
  status: ChallanStatus
  dispatchedOn: string | null
  deliveredOn: string | null
  receivedBy: string | null
  canEdit: boolean
  /** Dispatched: only the transport details can change. */
  canEditTransport: boolean
  canDispatch: boolean
  /** On a Ready challan: a job card on it that was moved back and is no longer packed, so it cannot go. */
  unpackedJob: string | null
  canDeliver: boolean
  canDelete: boolean
  canPrint: boolean
  version: number
}

/** What the order's Dispatch tab and the challan form need. */
export interface DispatchOptions {
  orderId: number
  orderNumber: string
  customerName: string
  orderStatus: string
  installationRequired: boolean
  defaultShowroomId: number | null
  showrooms: { id: number; name: string }[]
  /** Packed job cards on no other challan (plus the ones on the challan being edited). */
  packedJobs: ChallanJob[]
  /** Job cards of the order not yet dispatched. */
  jobsLeft: number
  canNewChallan: boolean
  canPlanInstallation: boolean
  /** Who to meet at the site: the delivery site's contact, else the customer's main one. */
  siteContactName: string | null
}

export interface ChallanInput {
  orderId: number
  challanDate: string
  showroomId: number | null
  jobCardIds: number[]
  packages: string[]
  transporter: string | null
  vehicleNumber: string | null
  lrNumber: string | null
  driverPhone: string | null
  version: number | null
}

export interface InstallationListItem {
  id: number
  orderId: number
  orderNumber: string
  customerName: string
  site: string | null
  plannedDate: string
  doneOn: string | null
  doneBy: string | null
  status: InstallationStatus
}

export interface Installation {
  id: number
  orderId: number
  orderNumber: string
  customerId: number
  customerName: string
  site: string | null
  siteAddress: string | null
  siteContact: string | null
  plannedDate: string
  doneOn: string | null
  doneBy: string | null
  notes: string | null
  signOffName: string | null
  status: InstallationStatus
  canEdit: boolean
  canMarkDone: boolean
  canDelete: boolean
  /** Who can finish a planned visit, when this person cannot. */
  waitingFor: string | null
  version: number
}

export interface DispatchListQuery { sort: string; search: string; status: string; orderId?: string }

export const CHALLANS_KEY = ['challans'] as const
export const INSTALLATIONS_KEY = ['installations'] as const
export const challanKey = (id: number) => ['challans', 'one', id] as const
export const installationKey = (id: number) => ['installations', 'one', id] as const
export const dispatchOptionsKey = (orderId: number, challanId?: number) => ['challans', 'order', orderId, challanId ?? 0] as const

export const getChallans = (q: DispatchListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<ChallanListItem>>(`/api/challans?${queryString({ ...q })}`, { signal })
export const exportChallans = (q: DispatchListQuery, columns: string[]) => downloadFile(`/api/challans/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getChallanStatuses = (signal?: AbortSignal) => apiFetch<StatusOption[]>('/api/challans/statuses', { signal })
export const getDispatchOptions = (orderId: number, challanId?: number, signal?: AbortSignal) =>
  apiFetch<DispatchOptions>(`/api/challans/order/${orderId}${challanId ? `?challanId=${challanId}` : ''}`, { signal })
export const getChallan = (id: number, signal?: AbortSignal) => apiFetch<Challan>(`/api/challans/${id}`, { signal })
export const createChallan = (input: ChallanInput) => apiFetch<Challan>('/api/challans', { body: input })
export const updateChallan = (id: number, input: ChallanInput) => apiFetch<Challan>(`/api/challans/${id}`, { method: 'PUT', body: input })
export const dispatchChallan = (id: number, version: number) => apiFetch<Challan>(`/api/challans/${id}/dispatch`, { body: { version } })
export const deliverChallan = (id: number, deliveredOn: string, receivedBy: string, version: number) =>
  apiFetch<Challan>(`/api/challans/${id}/deliver`, { body: { deliveredOn, receivedBy, version } })
export const makeDispatchMessage = (id: number) => apiFetch<{ mobile: string | null; text: string }>(`/api/challans/${id}/message`, { body: {} })
export const deleteChallan = (id: number) => apiFetch<void>(`/api/challans/${id}`, { method: 'DELETE' })
export const downloadChallanPdf = (id: number) => downloadFile(`/api/challans/${id}/pdf`)

export const getInstallations = (q: DispatchListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<InstallationListItem>>(`/api/installations?${queryString({ ...q })}`, { signal })
export const exportInstallations = (q: DispatchListQuery, columns: string[]) => downloadFile(`/api/installations/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getInstallationStatuses = (signal?: AbortSignal) => apiFetch<StatusOption[]>('/api/installations/statuses', { signal })
export const getInstallation = (id: number, signal?: AbortSignal) => apiFetch<Installation>(`/api/installations/${id}`, { signal })
export const saveInstallation = (id: number | null, input: { orderId: number; plannedDate: string; doneBy: string | null; notes: string | null; version: number | null }) =>
  id === null ? apiFetch<Installation>('/api/installations', { body: input }) : apiFetch<Installation>(`/api/installations/${id}`, { method: 'PUT', body: input })
export const markInstallationDone = (id: number, input: { doneOn: string; doneBy: string; signOffName: string; notes: string | null; version: number }) =>
  apiFetch<Installation>(`/api/installations/${id}/done`, { body: input })
export const deleteInstallation = (id: number) => apiFetch<void>(`/api/installations/${id}`, { method: 'DELETE' })

export const CHALLAN_BADGE: Record<ChallanStatus, BadgeVariant> = { Ready: 'neutral', Dispatched: 'accent', Delivered: 'ok' }
export const INSTALLATION_BADGE: Record<InstallationStatus, BadgeVariant> = { Planned: 'warn', Done: 'ok' }

export { statusName } from '../../shared/lib/statusName'
