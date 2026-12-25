import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import { statusName } from '../../shared/lib/statusName'
import type { Paged } from '../settings/settingsApi'

// API types for Suppliers and Purchase orders (task 3.2). Same shapes as Application/Purchase/*Contracts.cs.
// Cost fields (rates, amounts, totals) are missing (not null) for people without See cost.

export interface SupplierListItem {
  id: number
  name: string
  contactPerson: string | null
  mobile: string | null
  city: string | null
  state: string
  paymentTermsDays: number | null
  isActive: boolean
}

export interface Supplier {
  id: number
  name: string
  gstin: string | null
  contactPerson: string | null
  mobile: string | null
  email: string | null
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  pinCode: string | null
  stateCode: string
  state: string
  paymentTermsDays: number | null
  materialsSupplied: string | null
  isActive: boolean
  canEdit: boolean
  version: number
}

export interface SupplierInput {
  name: string
  gstin: string | null
  contactPerson: string | null
  mobile: string | null
  email: string | null
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  pinCode: string | null
  stateCode: string
  paymentTermsDays: number | null
  materialsSupplied: string | null
  isActive: boolean
  version: number | null
}

export interface SupplierListQuery {
  sort: string
  search: string
  showInactive: boolean
}

export const SUPPLIERS_KEY = ['suppliers'] as const
export const supplierKey = (id: number) => ['suppliers', 'one', id] as const

export const getSuppliers = (q: SupplierListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<SupplierListItem>>(`/api/suppliers?${queryString({ ...q })}`, { signal })
export const exportSuppliers = (q: SupplierListQuery, columns: string[]) =>
  downloadFile(`/api/suppliers/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getSupplier = (id: number, signal?: AbortSignal) => apiFetch<Supplier>(`/api/suppliers/${id}`, { signal })
export const createSupplier = (input: SupplierInput) => apiFetch<Supplier>('/api/suppliers', { body: input })
export const updateSupplier = (id: number, input: SupplierInput) => apiFetch<Supplier>(`/api/suppliers/${id}`, { method: 'PUT', body: input })

// ---- Purchase orders ----

export type PurchaseOrderStatus = 'Draft' | 'PendingApproval' | 'Approved' | 'Sent' | 'PartReceived' | 'Received' | 'Closed' | 'Cancelled'

export interface PurchaseOrderListItem {
  id: number
  number: string
  poDate: string
  expectedDate: string | null
  supplier: string
  grandTotal?: number
  status: PurchaseOrderStatus
}

export interface PurchaseOrderLine {
  materialId: number
  materialCode: string
  materialName: string
  unit: string
  hsnCode: string | null
  quantity: number
  rate?: number
  taxRateId: number
  gstPercent: number
  taxable?: number
  gst?: number
  amount?: number
}

export interface PurchaseOrderTotals {
  isInterState: boolean
  taxable: number
  cgst: number
  sgst: number
  igst: number
  roundOff: number
  grandTotal: number
  amountInWords: string
}

export interface PurchaseOrder {
  id: number
  number: string
  poDate: string
  supplierId: number
  supplier: string
  expectedDate: string | null
  terms: string | null
  notes: string | null
  status: PurchaseOrderStatus
  statusName: string
  lines: PurchaseOrderLine[]
  totals?: PurchaseOrderTotals
  returnedReason: string | null
  cancelledReason: string | null
  approvedBy: string | null
  approvedAtUtc: string | null
  sentAtUtc: string | null
  canEdit: boolean
  canSubmit: boolean
  willWaitForApproval: boolean
  canApprove: boolean
  canReturn: boolean
  canSend: boolean
  canCancel: boolean
  canDelete: boolean
  canReceive: boolean
  canClose: boolean
  version: number
}

export interface PurchaseOrderLineInput {
  materialId: number
  quantity: number
  rate: number
  taxRateId: number | null
}

export interface PurchaseOrderInput {
  supplierId: number
  expectedDate: string | null
  terms: string | null
  notes: string | null
  lines: PurchaseOrderLineInput[]
  version: number | null
}

export interface PurchaseOrderPreview {
  lineAmounts: number[]
  totals: PurchaseOrderTotals
}

export interface PoSupplierOption { id: number; name: string; stateCode: string; isActive: boolean }
export interface PoMaterialOption {
  id: number
  code: string
  name: string
  unit: string
  hsnCode: string | null
  taxRateId: number | null
  lastPurchaseRate?: number | null
  isActive: boolean
}
export interface PoTaxRateOption { id: number; name: string; ratePercent: number; isActive: boolean }

export interface PurchaseOrderOptions {
  suppliers: PoSupplierOption[]
  materials: PoMaterialOption[]
  taxRates: PoTaxRateOption[]
  statuses: { key: string; name: string }[]
  defaultTerms: string | null
  canSeeCost: boolean
}

export interface PurchaseOrderShare {
  mobile: string | null
  email: string | null
  whatsAppText: string
  emailSubject: string
  emailBody: string
}

export type PurchaseOrderAction = 'submit' | 'approve' | 'return' | 'sent' | 'cancel' | 'close'

export interface PurchaseOrderListQuery {
  sort: string
  search: string
  status: string
  supplierId: string
}

export const PURCHASE_ORDERS_KEY = ['purchase-orders'] as const
export const PURCHASE_ORDER_OPTIONS_KEY = ['purchase-orders', 'options'] as const
export const purchaseOrderKey = (id: number) => ['purchase-orders', 'one', id] as const

export const getPurchaseOrders = (q: PurchaseOrderListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<PurchaseOrderListItem>>(`/api/purchase-orders?${queryString({ ...q })}`, { signal })
export const exportPurchaseOrders = (q: PurchaseOrderListQuery, columns: string[]) =>
  downloadFile(`/api/purchase-orders/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getPurchaseOrderOptions = (signal?: AbortSignal) => apiFetch<PurchaseOrderOptions>('/api/purchase-orders/options', { signal })
export const getPurchaseOrder = (id: number, signal?: AbortSignal) => apiFetch<PurchaseOrder>(`/api/purchase-orders/${id}`, { signal })
export const previewPurchaseOrder = (input: { supplierId: number; lines: PurchaseOrderLineInput[] }, signal?: AbortSignal) =>
  apiFetch<PurchaseOrderPreview>('/api/purchase-orders/preview', { body: input, signal })
export const createPurchaseOrder = (input: PurchaseOrderInput) => apiFetch<PurchaseOrder>('/api/purchase-orders', { body: input })
export const updatePurchaseOrder = (id: number, input: PurchaseOrderInput) =>
  apiFetch<PurchaseOrder>(`/api/purchase-orders/${id}`, { method: 'PUT', body: input })
export const deletePurchaseOrder = (id: number) => apiFetch<void>(`/api/purchase-orders/${id}`, { method: 'DELETE' })
export const actOnPurchaseOrder = (id: number, action: PurchaseOrderAction, version: number, reason: string | null = null) =>
  apiFetch<PurchaseOrder>(`/api/purchase-orders/${id}/${action}`, { body: { reason, version } })
export const getPurchaseOrderShare = (id: number, signal?: AbortSignal) => apiFetch<PurchaseOrderShare>(`/api/purchase-orders/${id}/share`, { signal })
export const downloadPurchaseOrderPdf = (id: number) => downloadFile(`/api/purchase-orders/${id}/pdf`)

/** Status → badge colour (design §5.4). */
export const PO_STATUS_BADGE: Record<PurchaseOrderStatus, BadgeVariant> = {
  Draft: 'neutral',
  PendingApproval: 'warn',
  Approved: 'accent',
  Sent: 'accent',
  PartReceived: 'warn',
  Received: 'ok',
  Closed: 'ok',
  Cancelled: 'bad',
}

/** The name Settings → Workflow gives a status (the key while the options load). */
export const poStatusName = (options: PurchaseOrderOptions | undefined, key: string) => statusName(options?.statuses, key)

// ---- Goods receipts (task 3.3) ----

export type GoodsReceiptStatus = 'Draft' | 'Posted'

export interface GoodsReceiptListItem {
  id: number
  number: string
  grnDate: string
  supplier: string
  purchaseOrderNumber: string | null
  supplierInvoiceNo: string | null
  status: GoodsReceiptStatus
}

export interface GoodsReceiptLine {
  materialId: number
  materialCode: string
  materialName: string
  unit: string
  purchaseOrderLineId: number | null
  ordered: number | null
  acceptedBefore: number | null
  receivedQuantity: number
  acceptedQuantity: number
  rejectedQuantity: number
  rate?: number
  note: string | null
}

export interface GoodsReceipt {
  id: number
  number: string
  grnDate: string
  supplierId: number
  supplier: string
  purchaseOrderId: number | null
  purchaseOrderNumber: string | null
  supplierInvoiceNo: string | null
  supplierInvoiceDate: string | null
  notes: string | null
  status: GoodsReceiptStatus
  lines: GoodsReceiptLine[]
  canEdit: boolean
  canPost: boolean
  canDelete: boolean
  /** A Draft whose purchase order takes no more goods: it can only be deleted. */
  orderClosed: boolean
  /** It has a supplier bill that is not cancelled; its number only for someone who may open it. */
  isBilled: boolean
  billId: number | null
  billNo: string | null
  version: number
}

export interface GoodsReceiptLineInput {
  materialId: number
  purchaseOrderLineId: number | null
  receivedQuantity: number
  acceptedQuantity: number
  rate: number
  note: string | null
}

export interface GoodsReceiptInput {
  grnDate: string | null
  supplierId: number
  purchaseOrderId: number | null
  supplierInvoiceNo: string | null
  supplierInvoiceDate: string | null
  notes: string | null
  lines: GoodsReceiptLineInput[]
  version: number | null
}

export interface GrOpenOrder { id: number; number: string; supplierId: number; supplier: string }
export interface GrMaterialOption { id: number; code: string; name: string; unit: string; lastPurchaseRate?: number | null; isActive: boolean }

export interface GoodsReceiptOptions {
  suppliers: { id: number; name: string; isActive: boolean }[]
  materials: GrMaterialOption[]
  openOrders: GrOpenOrder[]
  canSeeCost: boolean
}

export interface GrOrderLine {
  purchaseOrderLineId: number
  materialId: number
  materialCode: string
  materialName: string
  unit: string
  ordered: number
  acceptedBefore: number
  balance: number
  rate?: number
}

export interface GoodsReceiptOrder { purchaseOrderId: number; number: string; supplierId: number; supplier: string; lines: GrOrderLine[] }

export interface GoodsReceiptListQuery { sort: string; search: string; status: string; supplierId: string }

export const GOODS_RECEIPTS_KEY = ['goods-receipts'] as const
export const GOODS_RECEIPT_OPTIONS_KEY = ['goods-receipts', 'options'] as const
export const goodsReceiptKey = (id: number) => ['goods-receipts', 'one', id] as const

export const getGoodsReceipts = (q: GoodsReceiptListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<GoodsReceiptListItem>>(`/api/goods-receipts?${queryString({ ...q })}`, { signal })
export const exportGoodsReceipts = (q: GoodsReceiptListQuery, columns: string[]) =>
  downloadFile(`/api/goods-receipts/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getGoodsReceiptOptions = (signal?: AbortSignal) => apiFetch<GoodsReceiptOptions>('/api/goods-receipts/options', { signal })
export const getGoodsReceiptOrder = (id: number, signal?: AbortSignal) => apiFetch<GoodsReceiptOrder>(`/api/goods-receipts/order/${id}`, { signal })
export const getGoodsReceipt = (id: number, signal?: AbortSignal) => apiFetch<GoodsReceipt>(`/api/goods-receipts/${id}`, { signal })
export const createGoodsReceipt = (input: GoodsReceiptInput) => apiFetch<GoodsReceipt>('/api/goods-receipts', { body: input })
export const updateGoodsReceipt = (id: number, input: GoodsReceiptInput) => apiFetch<GoodsReceipt>(`/api/goods-receipts/${id}`, { method: 'PUT', body: input })
export const postGoodsReceipt = (id: number, version: number) => apiFetch<GoodsReceipt>(`/api/goods-receipts/${id}/post`, { body: { version } })
export const deleteGoodsReceipt = (id: number) => apiFetch<void>(`/api/goods-receipts/${id}`, { method: 'DELETE' })

export const GRN_STATUS_BADGE: Record<GoodsReceiptStatus, BadgeVariant> = { Draft: 'neutral', Posted: 'ok' }
