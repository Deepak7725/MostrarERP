import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { Option } from '../crm/leadsApi'
import type { Paged } from '../settings/settingsApi'

// API types for Receipts (task 2.1; payments against invoices task 4.2). Same shapes as Application/Sales/ReceiptContracts.cs.

/** "Refunded": the money of a cancelled order was paid back. */
export type ReceiptStatus = 'Received' | 'Cancelled' | 'Refunded'

export interface Receipt {
  id: number
  number: string
  receiptDate: string
  /** Blank for a payment against invoices (task 4.2). */
  orderId: number | null
  orderNumber: string | null
  customerId: number
  customerName: string
  mode: string
  reference: string | null
  bankAccount: string | null
  amount: number
  status: ReceiptStatus
  cancelReason: string | null
  /** "Refund" or "Credit": what was decided for this money when its order was cancelled. */
  orderCancelOutcome: 'Refund' | 'Credit' | null
  receivedBy: string | null
  /** The invoice numbers it is set against. */
  invoices: string | null
  /** Its money left as customer credit. */
  credit: number
  canCancel: boolean
  version: number
  refundedOn: string | null
  refundMode: string | null
  refundReference: string | null
  canMarkRefunded: boolean
  /** Numbers of the orders its credit was set on (task H.3). */
  creditOnOrders: string | null
  /** Its credit paid back to the customer. */
  paidBack: number
}

export interface ReceiptOptions {
  modes: Option[]
  /** Payment modes that need no bank account. */
  cashModeIds: number[]
  bankAccounts: Option[]
}

export interface ReceiptListQuery {
  sort: string
  search: string
  /** "Received", "Cancelled" or "all". */
  status: string
  modeId: string
  from: string
  to: string
  orderId?: string
  customerId?: string
}

export const RECEIPTS_KEY = ['receipts'] as const
export const RECEIPT_OPTIONS_KEY = ['receipts', 'options'] as const

export const getReceipts = (q: ReceiptListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<Receipt>>(`/api/receipts?${queryString({ ...q })}`, { signal })
export const exportReceipts = (q: ReceiptListQuery, columns: string[]) =>
  downloadFile(`/api/receipts/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getReceiptOptions = (signal?: AbortSignal) => apiFetch<ReceiptOptions>('/api/receipts/options', { signal })

export const createReceipt = (input: {
  orderId: number
  receiptDate: string
  paymentModeId: number
  reference: string | null
  bankAccountId: number | null
  amount: number
  clientKey: string
}, signal?: AbortSignal) => apiFetch<Receipt>('/api/receipts', { body: input, signal })
export const cancelReceipt = (id: number, reason: string, version: number) => apiFetch<Receipt>(`/api/receipts/${id}/cancel`, { body: { reason, version } })
export const markReceiptRefunded = (id: number, input: { refundedOn: string; paymentModeId: number; reference: string | null; version: number }) =>
  apiFetch<Receipt>(`/api/receipts/${id}/refunded`, { body: input })
export const downloadReceiptPdf = (id: number) => downloadFile(`/api/receipts/${id}/pdf`)

export const RECEIPT_BADGE: Record<ReceiptStatus, BadgeVariant> = { Received: 'ok', Cancelled: 'bad', Refunded: 'neutral' }
