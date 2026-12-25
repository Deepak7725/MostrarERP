import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import { statusName } from '../../shared/lib/statusName'
import type { Paged } from '../settings/settingsApi'

// API types for Job cards (task 2.3). Same shapes as Application/Production/JobCardContracts.cs.

export type JobCardStatus = 'Open' | 'InProduction' | 'QC' | 'Packed' | 'Done' | 'OnHold' | 'Rework' | 'Cancelled'
/** Why a job is late, the most serious first (task J.4). */
export type LateReason = 'TargetPassed' | 'StageOver' | 'TimeShort'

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
  /** The order line these pieces are; null for a typed part. Lets the challan and the invoice say what was sent (task H.2). */
  orderLineId: number | null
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
  stages: JobCardStage[]
  createdAtUtc: string
  createdBy: string | null
  canEdit: boolean
  canDelete: boolean
  version: number
  late: boolean
  /** null when not late. */
  lateReason: LateReason | null
  /** The order is on hold: the job cannot move. */
  onHold: boolean
  /** Start / Done / QC (Production board Edit right). */
  canMove: boolean
  /** Owner only. */
  canMoveBack: boolean
}

export type JobCardStageStatus = 'Waiting' | 'InProgress' | 'Done'

export interface JobCardStage {
  name: string
  plannedDays: number
  isQc: boolean
  status: JobCardStageStatus
  startedAtUtc: string | null
  doneAtUtc: string | null
  note: string | null
}

/** Production board (task 2.4). Column keys: "open", "s:<stage name>", "packed". */
export interface BoardColumn {
  key: string
  name: string
  isQc: boolean
}

export interface BoardCard {
  id: number
  number: string
  title: string
  orderId: number
  orderNumber: string
  customerName: string
  targetDate: string
  status: JobCardStatus
  column: string
  /** The card's own stage names. */
  stages: string[]
  /** −1 while Open, stages.length once Packed. */
  currentStage: number
  atQc: boolean
  /** null when the next step is Packed. */
  nextStage: string | null
  late: boolean
  /** null when not late. */
  lateReason: LateReason | null
  onHold: boolean
  version: number
}

export interface ProductionBoard {
  columns: BoardColumn[]
  cards: BoardCard[]
  canMove: boolean
  canMoveBack: boolean
}

export type JobMove = 'start' | 'finish-stage' | 'qc-pass' | 'rework' | 'move-back' | 'undo-move'

export interface JobMoveInput {
  version: number
  note?: string | null
  toStage?: number | null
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
/** `start`: "Start making" (task G.2): made and started in one save; an order that has a card gets that one, never a second. */
export const createJobCard = (orderId: number, input: JobCardInput, start = false) => apiFetch<JobCard>('/api/job-cards', { body: { orderId, ...input, start } })
export const updateJobCard = (id: number, input: JobCardInput, version: number) =>
  apiFetch<JobCard>(`/api/job-cards/${id}`, { method: 'PUT', body: { ...input, version } })
export const deleteJobCard = (id: number, version: number) => apiFetch<void>(`/api/job-cards/${id}?version=${version}`, { method: 'DELETE' })
/** A move button stays busy this long, so a quick second tap never lands on the next step or on the card that slides under the finger. */
export const TAP_MS = 600

export const BOARD_KEY = ['job-cards', 'board'] as const
export const getBoard = (signal?: AbortSignal) => apiFetch<ProductionBoard>('/api/production/board', { signal })
export const moveJob = (id: number, move: JobMove, input: JobMoveInput) => apiFetch<JobCard>(`/api/job-cards/${id}/${move}`, { body: input })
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
  Cancelled: 'bad',
}

/** The name Settings → Workflow gives a status (the key while the options load). */
export const jobCardStatusName = (options: JobCardOptions | undefined, key: string): string => statusName(options?.statuses, key)
