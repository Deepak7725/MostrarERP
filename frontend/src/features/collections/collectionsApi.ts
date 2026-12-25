import type { QueryClient } from '@tanstack/react-query'
import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { Paged } from '../settings/settingsApi'
import { DASHBOARD_KEY } from '../dashboard/dashboardApi'
import { INVOICES_KEY, type InvoiceTotals } from '../invoices/invoicesApi'
import { ORDERS_KEY } from '../orders/ordersApi'
import { RECEIPTS_KEY, type Receipt } from '../receipts/receiptsApi'

// API types for Collections (task 4.2). Same shapes as Application/Sales/CollectionContracts.cs.

export interface OpenInvoice {
  id: number
  number: string
  invoiceDate: string
  dueDate: string
  grandTotal: number
  balance: number
  daysOverdue: number
  /** False: the old salesperson's invoice of a customer handed over; shown as a plain number (task J.2). */
  canOpen: boolean
}

/** What a customer owes (open invoices, oldest due first) and their credit. */
export interface CustomerAccount {
  customerId: number
  customerName: string
  owed: number
  overdue: number
  credit: number
  openInvoices: OpenInvoice[]
}

export interface OutstandingRow {
  customerId: number
  customerName: string
  salesperson: string | null
  invoices: number
  oldestDue: string | null // null: only free credit, nothing owed
  notDue: number
  days1To30: number
  days31To60: number
  days61To90: number
  over90: number
  total: number
  credit: number
}

export type OutstandingTotals = Pick<OutstandingRow, 'notDue' | 'days1To30' | 'days31To60' | 'days61To90' | 'over90' | 'total' | 'credit'>

export interface OutstandingPage extends Paged<OutstandingRow> {
  /** Sums of every matching customer, not only this page. */
  totals: OutstandingTotals
}

export interface OutstandingQuery {
  sort: string
  search: string
  /** "true" = only customers with money past the due date. */
  overdueOnly: string
}

export type CreditNoteStatus = 'Issued' | 'Cancelled'

export interface CreditNoteListItem {
  id: number
  number: string
  noteDate: string
  invoiceId: number
  invoiceNumber: string
  customerName: string
  reason: string
  grandTotal: number
  status: CreditNoteStatus
}

export interface CreditNoteLine {
  invoiceLineId: number
  description: string
  hsnCode: string | null
  unit: string | null
  quantity: number
  rate: number
  discountPercent: number
  gstPercent: number
  taxable: number
  gst: number
  amount: number
}

export interface CreditNote {
  id: number
  number: string
  noteDate: string
  invoiceId: number
  invoiceNumber: string
  customerId: number
  customerName: string
  reason: string
  status: CreditNoteStatus
  cancelReason: string | null
  lines: CreditNoteLine[]
  totals: InvoiceTotals
  /** Taken off the invoice's balance; the rest became customer credit. */
  applied: number
  canCancel: boolean
  version: number
  /** Its goods are free for a new invoice (task H.4). */
  billAgain: boolean
  /** Of its customer credit, what is still free. */
  creditLeft: number
  paidBack: number
}

/** Customer credit paid back to the customer (task H.3). */
export interface CreditRefund {
  id: number
  customerId: number
  refundDate: string
  mode: string
  reference: string | null
  bankAccount: string | null
  amount: number
  /** The receipts and credit notes the money came from: "REC/0001, CN/0002". */
  sources: string
  status: 'Paid' | 'Cancelled'
  cancelReason: string | null
  paidBy: string | null
  canCancel: boolean
  version: number
}

/** An invoice line with what can still be credited back. */
export interface CreditableLine {
  invoiceLineId: number
  description: string
  unit: string | null
  billed: number
  left: number
  rate: number
  discountPercent: number
  gstPercent: number
}

export interface CreditNoteListQuery {
  sort: string
  search: string
  status: string
  from: string
  to: string
  invoiceId?: string
  customerId?: string
}

export const OUTSTANDING_KEY = ['outstanding'] as const
export const CREDIT_NOTES_KEY = ['credit-notes'] as const
export const CREDIT_REFUNDS_KEY = ['credit-refunds'] as const
export const accountKey = (customerId: number) => ['outstanding', 'account', customerId] as const
export const creditNoteKey = (id: number) => ['credit-notes', 'one', id] as const

export const getOutstanding = (q: OutstandingQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<OutstandingPage>(`/api/outstanding?${queryString({ ...q })}`, { signal })
export const exportOutstanding = (q: OutstandingQuery, columns: string[]) =>
  downloadFile(`/api/outstanding/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getAccount = (customerId: number, signal?: AbortSignal) => apiFetch<CustomerAccount>(`/api/outstanding/customers/${customerId}`, { signal })
export const makeReminder = (customerId: number) =>
  apiFetch<{ mobile: string | null; text: string }>(`/api/outstanding/customers/${customerId}/reminder`, { body: {} })

export const receivePayment = (input: {
  customerId: number
  receiptDate: string
  paymentModeId: number
  reference: string | null
  bankAccountId: number | null
  amount: number
  allocations: { invoiceId: number; amount: number }[]
  clientKey: string
}, signal?: AbortSignal) => apiFetch<Receipt>('/api/receipts/payments', { body: input, signal })

export const getCreditNotes = (q: CreditNoteListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<CreditNoteListItem>>(`/api/credit-notes?${queryString({ ...q })}`, { signal })
export const exportCreditNotes = (q: CreditNoteListQuery, columns: string[]) =>
  downloadFile(`/api/credit-notes/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getCreditNote = (id: number, signal?: AbortSignal) => apiFetch<CreditNote>(`/api/credit-notes/${id}`, { signal })
export const getCreditable = (invoiceId: number, signal?: AbortSignal) => apiFetch<CreditableLine[]>(`/api/credit-notes/creditable/${invoiceId}`, { signal })
export const createCreditNote = (input: { invoiceId: number; noteDate: string; reason: string; lines: { invoiceLineId: number; quantity: number }[]; billAgain: boolean; clientKey: string }, signal?: AbortSignal) =>
  apiFetch<CreditNote>('/api/credit-notes', { body: input, signal })
export const cancelCreditNote = (id: number, reason: string, version: number) => apiFetch<CreditNote>(`/api/credit-notes/${id}/cancel`, { body: { reason, version } })
export const downloadCreditNotePdf = (id: number) => downloadFile(`/api/credit-notes/${id}/pdf`)

export const getCreditRefunds = (customerId: number, signal?: AbortSignal) => apiFetch<CreditRefund[]>(`/api/credit-refunds?customerId=${customerId}`, { signal })
export const payBackCredit = (input: {
  customerId: number
  refundDate: string
  paymentModeId: number
  reference: string | null
  bankAccountId: number | null
  amount: number
  clientKey: string
}, signal?: AbortSignal) => apiFetch<CreditRefund>('/api/credit-refunds', { body: input, signal })
export const cancelCreditRefund = (id: number, reason: string, version: number) => apiFetch<CreditRefund>(`/api/credit-refunds/${id}/cancel`, { body: { reason, version } })

export const CREDIT_NOTE_BADGE: Record<CreditNoteStatus, BadgeVariant> = { Issued: 'ok', Cancelled: 'bad' }

/**
 * Splits a payment over the open invoices: the invoice picked first (if any), then the rest oldest due first, never more
 * than an invoice's balance. Returns invoice id → amount in paise-safe rupees; what is left over becomes customer credit.
 */
export function splitOldestFirst(amount: number, invoices: OpenInvoice[], firstId?: number): Record<number, number> {
  const order = [...invoices.filter((i) => i.id === firstId), ...invoices.filter((i) => i.id !== firstId)]
  let left = Math.round(amount * 100)
  const out: Record<number, number> = {}
  for (const inv of order) {
    const take = Math.max(0, Math.min(left, Math.round(inv.balance * 100)))
    out[inv.id] = take / 100
    left -= take
  }
  return out
}

/** Everything that shows money owed or received is fetched again after a payment, credit use, pay-back or credit note. */
export async function refreshMoney(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: INVOICES_KEY }),
    queryClient.invalidateQueries({ queryKey: RECEIPTS_KEY }),
    queryClient.invalidateQueries({ queryKey: OUTSTANDING_KEY }),
    queryClient.invalidateQueries({ queryKey: CREDIT_NOTES_KEY }),
    queryClient.invalidateQueries({ queryKey: CREDIT_REFUNDS_KEY }),
    queryClient.invalidateQueries({ queryKey: DASHBOARD_KEY }),
    queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
    queryClient.invalidateQueries({ queryKey: ['records'] }),
  ])
}
