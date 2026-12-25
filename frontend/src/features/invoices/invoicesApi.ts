import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { Paged } from '../settings/settingsApi'

// API types for Invoices (task 4.1). Same shapes as Application/Sales/InvoiceContracts.cs.

export type InvoiceStatus = 'Draft' | 'Raised' | 'PartPaid' | 'Paid' | 'Cancelled'

export interface InvoiceListItem {
  id: number
  /** Blank on a Draft (the number is given at Raise). */
  number: string | null
  invoiceDate: string
  dueDate: string
  customerName: string
  orderNumber: string
  grandTotal: number
  balance: number
  status: InvoiceStatus
}

export interface InvoiceLine {
  salesOrderLineId: number
  isCharge: boolean
  description: string
  details: string | null
  unit: string | null
  hsnCode: string | null
  /** False: the order line has no HSN, so it can be typed on the Draft. */
  hsnFromOrder: boolean
  ordered: number
  /** Ordered − billed on other raised invoices. */
  leftToBill: number
  /** 0 on a Draft = not billed now. */
  quantity: number
  /** On a Draft: how many went out on dispatched challans. null = not known (never the same as 0). */
  sent: number | null
  rate: number
  discountPercent: number
  gstPercent: number
  taxable: number
  gst: number
  amount: number
}

export interface InvoiceTotals {
  isInterState: boolean
  taxable: number
  cgst: number
  sgst: number
  igst: number
  roundOff: number
  grandTotal: number
  amountInWords: string
}

export interface Invoice {
  id: number
  number: string | null
  invoiceDate: string
  dueDate: string
  customerId: number
  customerName: string
  customerGstin: string | null
  orderId: number
  orderNumber: string
  shipTo: string | null
  placeOfSupply: string
  sellerStateCode: string
  status: InvoiceStatus
  cancelReason: string | null
  lines: InvoiceLine[]
  totals: InvoiceTotals
  advances: InvoiceAdvance[]
  /** On a Draft: advance on the order not used by another invoice (taken off at Raise). */
  advanceAvailable: number
  advanceAdjusted: number
  /** Task 4.2: receipts and customer credit set against it after Raise. */
  amountPaid: number
  /** Task 4.2: credit notes against it (the part that fitted its balance). */
  credited: number
  payments: InvoiceMoney[]
  balance: number
  /** The customer's credit that Use credit can set against this invoice. */
  creditAvailable: number
  canEdit: boolean
  canRaise: boolean
  canCancel: boolean
  canDelete: boolean
  canReceivePayment: boolean
  canUseCredit: boolean
  /** False too when everything is credited back. */
  canCreditNote: boolean
  /** Issued ones with their whole amount; none without the right to see credit notes. */
  creditNotes: { id: number; number: string; date: string; amount: number; billAgain: boolean }[]
  version: number
}

/** The order's advance taken off the invoice. `isCredit`: customer credit set on the order; its source is `creditNoteId` or `receiptId`, and a receipt can come twice. */
export interface InvoiceAdvance {
  receiptId: number | null
  receiptNumber: string
  receiptDate: string
  amount: number
  isCredit: boolean
  creditNoteId: number | null
}

/** Money set against an invoice after Raise: a receipt ("Payment"), credit from a credit note ("Credit") or a credit note itself. */
export interface InvoiceMoney {
  kind: 'Payment' | 'Credit' | 'CreditNote'
  /** The receipt or the credit note. */
  sourceId: number
  number: string
  date: string
  amount: number
}

export interface InvoiceInput {
  invoiceDate: string
  placeOfSupply: string
  lines: { salesOrderLineId: number; quantity: number; hsnCode: string | null }[]
  version: number
}

export interface InvoiceListQuery {
  sort: string
  search: string
  status: string
  from: string
  to: string
  orderId?: string
  customerId?: string
}

export interface StatusOption { key: string; name: string }

export type InvoiceCopy = 'original' | 'duplicate' | 'triplicate'

export const INVOICES_KEY = ['invoices'] as const
export const INVOICE_STATUSES_KEY = ['invoices', 'statuses'] as const
export const invoiceKey = (id: number) => ['invoices', 'one', id] as const

export const getInvoices = (q: InvoiceListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<InvoiceListItem>>(`/api/invoices?${queryString({ ...q })}`, { signal })
export const exportInvoices = (q: InvoiceListQuery, columns: string[]) =>
  downloadFile(`/api/invoices/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getInvoiceStatuses = (signal?: AbortSignal) => apiFetch<StatusOption[]>('/api/invoices/statuses', { signal })
export const getInvoice = (id: number, signal?: AbortSignal) => apiFetch<Invoice>(`/api/invoices/${id}`, { signal })
export const createInvoice = (orderId: number) => apiFetch<Invoice>('/api/invoices', { body: { orderId } })
export const updateInvoice = (id: number, input: InvoiceInput) => apiFetch<Invoice>(`/api/invoices/${id}`, { method: 'PUT', body: input })
export const raiseInvoice = (id: number, version: number) => apiFetch<Invoice>(`/api/invoices/${id}/raise`, { body: { version } })
export const cancelInvoice = (id: number, reason: string, version: number) => apiFetch<Invoice>(`/api/invoices/${id}/cancel`, { body: { reason, version } })
export const applyCredit = (id: number, amount: number, version: number) => apiFetch<Invoice>(`/api/invoices/${id}/use-credit`, { body: { amount, version } })
export const deleteInvoice = (id: number) => apiFetch<void>(`/api/invoices/${id}`, { method: 'DELETE' })
export const downloadInvoicePdf = (id: number, copy: InvoiceCopy) => downloadFile(`/api/invoices/${id}/pdf?copy=${copy}`)

export const INVOICE_BADGE: Record<InvoiceStatus, BadgeVariant> = { Draft: 'neutral', Raised: 'accent', PartPaid: 'warn', Paid: 'ok', Cancelled: 'bad' }

export { statusName as invoiceStatusName } from '../../shared/lib/statusName'
