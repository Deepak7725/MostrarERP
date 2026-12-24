import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { Option } from '../crm/leadsApi'
import type { Paged } from '../settings/settingsApi'
import type { OrderStep } from './orderActions'

// API types for Sales orders (task 2.2). Same shapes as Application/Sales/SalesOrderContracts.cs.

export type OrderStatus = 'Confirmed' | 'InProduction' | 'Ready' | 'Dispatched' | 'Installed' | 'Closed' | 'OnHold' | 'Cancelled'

export interface OrderListItem {
  id: number
  number: string
  orderDate: string
  promisedDate: string
  customerName: string
  assignedTo: string | null
  quotationNumber: string
  grandTotal: number
  advanceRequired: number
  isLate: boolean
  status: OrderStatus
}

export interface OrderLine {
  isCharge: boolean
  productCode: string | null
  variantLabel: string | null
  description: string
  finish: string | null
  colour: string | null
  unit: string | null
  hsnCode: string | null
  quantity: number
  rate: number
  discountPercent: number
  gstPercent: number
  taxable: number
  gst: number
  amount: number
  /** The product size, whole mm. */
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
}

export interface OrderTotals {
  isInterState: boolean
  gross: number
  discount: number
  taxable: number
  cgst: number
  sgst: number
  igst: number
  roundOff: number
  grandTotal: number
  amountInWords: string
}

export interface Order {
  id: number
  number: string
  orderDate: string
  promisedDate: string
  isLate: boolean
  installationRequired: boolean
  customerId: number
  customerName: string
  customerCode: string | null
  contactName: string | null
  mobile: string | null
  gstin: string | null
  showroomId: number | null
  showroom: string | null
  quotationId: number
  quotationNumber: string
  quotationVersion: number
  placeOfSupply: string
  sellerStateCode: string
  assignedToId: number
  assignedTo: string | null
  notes: string | null
  status: OrderStatus
  cancelReason: string | null
  lines: OrderLine[]
  charges: OrderLine[]
  totals: OrderTotals
  advanceRequired: number
  advanceReceived: number
  /** The order total less all the customer paid or was credited, on the order or on its invoices. */
  leftToReceive: number
  approvedDesign: { revision: string; approvedOn: string | null; approvedBy: string | null } | null
  /** The 3D design revision its quotation was counted from (task F.47). */
  shopDesign?: { id: number; number: string; revision: string } | null
  createdAtUtc: string
  createdBy: string | null
  canEdit: boolean
  canHold: boolean
  canResume: boolean
  canCancel: boolean
  version: number
  /** Task 3.4: net material issued to the order's job cards; missing without See cost. */
  materialCost?: number
  /** Invoices: the person may make one and something is still left to bill (task 4.1). */
  canInvoice: boolean
  /** Before production starts; after that `canEdit` covers only the promised date and the installation tick (task G.1). */
  canEditAll: boolean
  progress: OrderProgress
}

/** How far the order is, for its next-step line (task G.1). */
export interface OrderProgress {
  jobs: number
  /** Job cards not packed yet; `jobId` when it is just one. */
  jobsLeft: number
  jobId: number | null
  /** Made but not dispatched. */
  challanId: number | null
  installationId: number | null
  installationDone: boolean
  leftToBill: boolean
  /** Money of a cancelled order still to give back. */
  refundDue: number
}

export interface OrderOptions {
  people: Option[]
  statuses: { key: OrderStatus; name: string; isOpen: boolean }[]
  canAssign: boolean
  /** Next step → who may do it, for "Waiting for Accounts" (task G.1). */
  doers: Partial<Record<OrderStep, string>>
}

export interface OrderListQuery {
  sort: string
  search: string
  /** A status key or "all". */
  status: string
  assignedToId: string
  /** "week", "late" or blank. */
  due: string
}

export type OrderAction = 'hold' | 'resume' | 'cancel'

export const ORDERS_KEY = ['orders'] as const
export const ORDER_OPTIONS_KEY = ['orders', 'options'] as const
export const orderKey = (id: number) => ['orders', 'one', id] as const

export const getOrders = (q: OrderListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<OrderListItem>>(`/api/orders?${queryString({ ...q })}`, { signal })
export const exportOrders = (q: OrderListQuery, columns: string[]) =>
  downloadFile(`/api/orders/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getOrderOptions = (signal?: AbortSignal) => apiFetch<OrderOptions>('/api/orders/options', { signal })
export const getOrder = (id: number, signal?: AbortSignal) => apiFetch<Order>(`/api/orders/${id}`, { signal })

/** Customer said yes, or Convert to order: `version` is the quotation's. A repeat gives back the order already made (task G.3). */
export const convertToOrder = (quotationId: number, input: { promisedDate: string; installationRequired: boolean; notes: string | null; version: number }) =>
  apiFetch<Order>(`/api/orders/from-quotation/${quotationId}`, { body: input })
export const updateOrder = (id: number, input: { promisedDate: string; installationRequired: boolean; assignedToId: number | null; notes: string | null; version: number }) =>
  apiFetch<Order>(`/api/orders/${id}`, { method: 'PUT', body: input })
/** `receiptsOutcome` ("Refund" or "Credit") is needed to cancel an order that has receipts. */
export const actOnOrder = (id: number, action: OrderAction, version: number, reason: string | null = null, receiptsOutcome: string | null = null) =>
  apiFetch<Order>(`/api/orders/${id}/${action}`, { body: { reason, version, receiptsOutcome } })

/** Status → badge colour (design §5.4). */
export const ORDER_BADGE: Record<OrderStatus, BadgeVariant> = {
  Confirmed: 'accent',
  InProduction: 'accent',
  Ready: 'ok',
  Dispatched: 'ok',
  Installed: 'ok',
  Closed: 'neutral',
  OnHold: 'warn',
  Cancelled: 'bad',
}

/** The name Settings → Workflow gives a status (the key while the options load). */
export const orderStatusName = (options: OrderOptions | undefined, key: string): string => options?.statuses.find((s) => s.key === key)?.name ?? key
