import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { HsnOption, ListOption } from '../catalogue/productsApi'
import type { Paged } from '../settings/settingsApi'

// API types for Materials (task 3.1). Same shapes as Application/Inventory/MaterialContracts.cs.
// Cost fields are missing (not null) for people without See cost.

export interface MaterialListItem {
  id: number
  code: string
  name: string
  category: string
  unit: string
  stockOnHand: number
  minimumStock: number | null
  reorderQuantity: number | null
  averageCost?: number
  stockValue?: number
  isLow: boolean
  isActive: boolean
}

export interface Material {
  id: number
  code: string
  name: string
  categoryId: number
  category: string
  unitId: number
  unit: string
  minimumStock: number | null
  reorderQuantity: number | null
  hsnCodeId: number | null
  hsnCode: string | null
  taxRateId: number | null
  gst: string | null
  lastPurchaseRate?: number | null
  averageCost?: number
  stockValue?: number
  stockOnHand: number
  isLow: boolean
  isActive: boolean
  openingDate: string | null
  openingQuantity: number | null
  openingRate?: number | null
  canChangeOpening: boolean
  canEdit: boolean
  /** More is on a purchase order with this status; null = on none. Its number only for someone who may open it. */
  openOrderStatus: 'Draft' | 'PendingApproval' | 'Approved' | 'Sent' | 'PartReceived' | null
  openOrderId: number | null
  openOrderNumber: string | null
  version: number
}

export interface MaterialInput {
  code: string
  name: string
  categoryId: number
  unitId: number
  minimumStock: number | null
  reorderQuantity: number | null
  hsnCodeId: number | null
  taxRateId: number | null
  isActive: boolean
  openingQuantity: number | null
  openingRate: number | null
  openingDate: string | null
  version: number | null
}

/** Stock movement kinds as the API sends them (numbers of Domain/Inventory StockMovementType). */
export const MOVEMENT_TEXT: Record<number, string> = {
  1: 'Opening stock',
  2: 'Goods receipt',
  3: 'Issue to job',
  4: 'Return from job',
  5: 'Adjustment',
}

export interface LedgerLine {
  id: number
  date: string
  type: number
  reference: string | null
  note: string | null
  quantityIn: number
  quantityOut: number
  balance: number
  rate?: number
}

export interface MaterialOptions {
  categories: ListOption[]
  units: ListOption[]
  hsnCodes: HsnOption[]
  taxRates: ListOption[]
  canSeeCost: boolean
}

export interface MaterialListQuery {
  sort: string
  search: string
  categoryId: string
  lowStock: boolean
  showInactive: boolean
}

export const MATERIALS_KEY = ['materials'] as const
export const MATERIAL_OPTIONS_KEY = ['materials', 'options'] as const
export const materialKey = (id: number) => ['materials', 'one', id] as const

export const getMaterials = (q: MaterialListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<MaterialListItem>>(`/api/materials?${queryString({ ...q })}`, { signal })

export const exportMaterials = (q: MaterialListQuery, columns: string[]) =>
  downloadFile(`/api/materials/export?${queryString({ ...q, columns: columns.join(',') })}`)

export const getMaterialOptions = (signal?: AbortSignal) => apiFetch<MaterialOptions>('/api/materials/options', { signal })
export const getMaterial = (id: number, signal?: AbortSignal) => apiFetch<Material>(`/api/materials/${id}`, { signal })
export const createMaterial = (input: MaterialInput) => apiFetch<Material>('/api/materials', { body: input })
export const updateMaterial = (id: number, input: MaterialInput) => apiFetch<Material>(`/api/materials/${id}`, { method: 'PUT', body: input })
export const getLedger = (id: number, page: number, pageSize: number, signal?: AbortSignal) =>
  apiFetch<Paged<LedgerLine>>(`/api/materials/${id}/ledger?${queryString({ page, pageSize })}`, { signal })

// Task 3.4: issue / return to a job card and stock adjustment (Application/Inventory/StockMoveContracts.cs).

export interface JobMaterialLine {
  materialId: number
  code: string
  name: string
  unit: string
  issued: number
  returned: number
  net: number
  cost?: number
}

export interface IssueChoice {
  id: number
  code: string
  name: string
  unit: string
  stockOnHand: number
}

export interface JobMaterials {
  lines: JobMaterialLine[]
  totalCost?: number
  canIssue: boolean
  canReturn: boolean
  choices: IssueChoice[]
}

export interface StockMoveLine {
  materialId: number
  quantity: number
}

export const jobMaterialsKey = (jobCardId: number) => ['materials', 'job', jobCardId] as const

export const getJobMaterials = (jobCardId: number, signal?: AbortSignal) =>
  apiFetch<JobMaterials>(`/api/job-cards/${jobCardId}/materials`, { signal })
export const moveJobMaterials = (jobCardId: number, kind: 'issue' | 'return', lines: StockMoveLine[], note: string | null) =>
  apiFetch<JobMaterials>(`/api/job-cards/${jobCardId}/materials/${kind}`, { body: { lines, note } })
export const adjustStock = (materialId: number, quantity: number, rate: number | null, reason: string) =>
  apiFetch<void>(`/api/materials/${materialId}/adjust`, { body: { quantity, rate, reason } })
