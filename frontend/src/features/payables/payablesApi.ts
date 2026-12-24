import type { QueryClient } from '@tanstack/react-query'
import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { Paged } from '../settings/settingsApi'
import type { PurchaseOrderTotals } from '../purchase/purchaseApi'
import type { ReceiptOptions } from '../receipts/receiptsApi'

// API types for payables and expenses (task 4.3). Same shapes as Application/Purchase/PayablesContracts.cs.

export type SupplierBillStatus = 'Open' | 'PartPaid' | 'Paid' | 'Cancelled'
export const BILL_STATUS_NAME: Record<SupplierBillStatus, string> = { Open: 'Open', PartPaid: 'Part paid', Paid: 'Paid', Cancelled: 'Cancelled' }
export const BILL_STATUS_BADGE: Record<SupplierBillStatus, BadgeVariant> = { Open: 'accent', PartPaid: 'warn', Paid: 'ok', Cancelled: 'neutral' }

export interface SupplierBillListItem {
  id: number
  supplierId: number
  supplier: string
  billNo: string
  billDate: string
  dueDate: string
  goodsReceiptNumber: string | null
  grandTotal: number
  balance: number
  status: SupplierBillStatus
}

export interface SupplierBillLine {
  description: string
  hsnCode: string | null
  quantity: number
  rate: number
  gstPercent: number
  taxable: number
  gst: number
  amount: number
}

export interface BillPayment { paymentId: number; number: string; paymentDate: string; amount: number }

export interface SupplierBill {
  id: number
  supplierId: number
  supplier: string
  billNo: string
  billDate: string
  dueDate: string
  goodsReceiptId: number | null
  goodsReceiptNumber: string | null
  notes: string | null
  status: SupplierBillStatus
  cancelReason: string | null
  lines: SupplierBillLine[]
  totals: PurchaseOrderTotals
  amountPaid: number
  balance: number
  payments: BillPayment[]
  canEdit: boolean
  canCancel: boolean
  canPay: boolean
  version: number
}

export interface SupplierBillLineInput { description: string; hsnCode: string | null; quantity: number; rate: number; gstPercent: number }

export interface SupplierBillInput {
  supplierId: number
  billNo: string
  billDate: string
  dueDate: string | null
  goodsReceiptId: number | null
  notes: string | null
  lines: SupplierBillLineInput[]
  version: number | null
}

export interface BillSupplierOption { id: number; name: string; stateCode: string; paymentTermsDays: number | null; isActive: boolean }
export interface BillableReceipt { id: number; number: string; supplierId: number; supplier: string }
export interface SupplierBillOptions { suppliers: BillSupplierOption[]; gstPercents: number[]; receipts: BillableReceipt[] }

export interface BillFromReceipt {
  goodsReceiptId: number
  number: string
  supplierId: number
  supplier: string
  supplierInvoiceNo: string | null
  supplierInvoiceDate: string | null
  lines: SupplierBillLineInput[]
}

export interface SupplierBillListQuery { sort: string; search: string; status: string; supplierId: string; from: string; to: string }

export type SupplierPaymentStatus = 'Paid' | 'Cancelled'
export const PAYMENT_STATUS_BADGE: Record<SupplierPaymentStatus, BadgeVariant> = { Paid: 'ok', Cancelled: 'neutral' }

export interface SupplierPaymentListItem {
  id: number
  number: string
  paymentDate: string
  supplierId: number
  supplier: string
  mode: string
  reference: string | null
  amount: number
  status: SupplierPaymentStatus
}

export interface PaidBill { billId: number; billNo: string; billDate: string; amount: number }

export interface SupplierPayment {
  id: number
  number: string
  paymentDate: string
  supplierId: number
  supplier: string
  mode: string
  reference: string | null
  bankAccount: string | null
  amount: number
  status: SupplierPaymentStatus
  cancelReason: string | null
  bills: PaidBill[]
  canCancel: boolean
  version: number
}

export interface SupplierPaymentListQuery { sort: string; search: string; status: string; supplierId: string; from: string; to: string }

export interface OpenBill { id: number; billNo: string; billDate: string; dueDate: string; grandTotal: number; balance: number; daysOverdue: number }
export interface SupplierAccount { supplierId: number; supplier: string; owed: number; overdue: number; openBills: OpenBill[] }

export interface PayablesRow {
  supplierId: number
  supplier: string
  bills: number
  oldestDue: string
  notDue: number
  days1To30: number
  days31To60: number
  days61To90: number
  over90: number
  total: number
}
export type PayablesTotals = Pick<PayablesRow, 'notDue' | 'days1To30' | 'days31To60' | 'days61To90' | 'over90' | 'total'>
export interface PayablesPage extends Paged<PayablesRow> { totals: PayablesTotals }
export interface PayablesQuery { sort: string; search: string; /** "true" = only suppliers with money past the due date. */ overdueOnly: string }

export interface ExpenseListItem {
  id: number
  expenseDate: string
  head: string
  amount: number
  gstAmount: number | null
  mode: string | null
  paidTo: string | null
  note: string | null
}

export interface Expense {
  id: number
  expenseDate: string
  expenseHeadId: number
  head: string
  amount: number
  gstAmount: number | null
  paymentModeId: number | null
  mode: string | null
  paidTo: string | null
  note: string | null
  canEdit: boolean
  canDelete: boolean
  version: number
}

export interface ExpenseInput {
  expenseDate: string
  expenseHeadId: number
  amount: number
  gstAmount: number | null
  paymentModeId: number | null
  paidTo: string | null
  note: string | null
  version: number | null
}

export interface ExpenseOptions { heads: { id: number; name: string }[]; modes: { id: number; name: string }[] }
export interface ExpenseListQuery { sort: string; search: string; headId: string; from: string; to: string }

export const BILLS_KEY = ['supplier-bills'] as const
export const BILL_OPTIONS_KEY = ['supplier-bills', 'options'] as const
export const billKey = (id: number) => ['supplier-bills', 'one', id] as const
export const SUPPLIER_PAYMENTS_KEY = ['supplier-payments'] as const
export const PAYMENT_OPTIONS_KEY = ['supplier-payments', 'options'] as const
export const paymentKey = (id: number) => ['supplier-payments', 'one', id] as const
export const PAYABLES_KEY = ['payables'] as const
export const supplierAccountKey = (id: number) => ['payables', 'account', id] as const
export const EXPENSES_KEY = ['expenses'] as const
export const EXPENSE_OPTIONS_KEY = ['expenses', 'options'] as const
export const expenseKey = (id: number) => ['expenses', 'one', id] as const

export const getBills = (q: SupplierBillListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<SupplierBillListItem>>(`/api/supplier-bills?${queryString({ ...q })}`, { signal })
export const exportBills = (q: SupplierBillListQuery, columns: string[]) =>
  downloadFile(`/api/supplier-bills/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getBillOptions = (signal?: AbortSignal) => apiFetch<SupplierBillOptions>('/api/supplier-bills/options', { signal })
export const getBillFromReceipt = (grnId: number, signal?: AbortSignal) => apiFetch<BillFromReceipt>(`/api/supplier-bills/from-receipt/${grnId}`, { signal })
export const getBill = (id: number, signal?: AbortSignal) => apiFetch<SupplierBill>(`/api/supplier-bills/${id}`, { signal })
export const createBill = (input: SupplierBillInput) => apiFetch<SupplierBill>('/api/supplier-bills', { body: input })
export const updateBill = (id: number, input: SupplierBillInput) => apiFetch<SupplierBill>(`/api/supplier-bills/${id}`, { method: 'PUT', body: input })
export const cancelBill = (id: number, reason: string, version: number) => apiFetch<SupplierBill>(`/api/supplier-bills/${id}/cancel`, { body: { reason, version } })

export const getSupplierPayments = (q: SupplierPaymentListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<SupplierPaymentListItem>>(`/api/supplier-payments?${queryString({ ...q })}`, { signal })
export const exportSupplierPayments = (q: SupplierPaymentListQuery, columns: string[]) =>
  downloadFile(`/api/supplier-payments/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getPaymentOptions = (signal?: AbortSignal) => apiFetch<ReceiptOptions>('/api/supplier-payments/options', { signal })
export const getSupplierPayment = (id: number, signal?: AbortSignal) => apiFetch<SupplierPayment>(`/api/supplier-payments/${id}`, { signal })
export const paySupplier = (input: {
  supplierId: number
  paymentDate: string
  paymentModeId: number
  reference: string | null
  bankAccountId: number | null
  amount: number
  allocations: { billId: number; amount: number }[]
  clientKey: string
}, signal?: AbortSignal) => apiFetch<SupplierPayment>('/api/supplier-payments', { body: input, signal })
export const cancelSupplierPayment = (id: number, reason: string, version: number) =>
  apiFetch<SupplierPayment>(`/api/supplier-payments/${id}/cancel`, { body: { reason, version } })

export const getPayables = (q: PayablesQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<PayablesPage>(`/api/payables?${queryString({ ...q })}`, { signal })
export const exportPayables = (q: PayablesQuery, columns: string[]) =>
  downloadFile(`/api/payables/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getSupplierAccount = (id: number, signal?: AbortSignal) => apiFetch<SupplierAccount>(`/api/payables/suppliers/${id}`, { signal })

export const getExpenses = (q: ExpenseListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<ExpenseListItem>>(`/api/expenses?${queryString({ ...q })}`, { signal })
export const exportExpenses = (q: ExpenseListQuery, columns: string[]) =>
  downloadFile(`/api/expenses/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getExpenseOptions = (signal?: AbortSignal) => apiFetch<ExpenseOptions>('/api/expenses/options', { signal })
export const getExpense = (id: number, signal?: AbortSignal) => apiFetch<Expense>(`/api/expenses/${id}`, { signal })
export const createExpense = (input: ExpenseInput & { clientKey: string }, signal?: AbortSignal) => apiFetch<Expense>('/api/expenses', { body: input, signal })
export const updateExpense = (id: number, input: ExpenseInput) => apiFetch<Expense>(`/api/expenses/${id}`, { method: 'PUT', body: input })
export const deleteExpense = (id: number) => apiFetch<void>(`/api/expenses/${id}`, { method: 'DELETE' })

/**
 * Splits a payment over a supplier's open bills: the bill picked first (if any), then the rest oldest due first, never more
 * than a bill's balance. Returns bill id → amount; whatever is left over cannot be saved (no supplier credit).
 */
export function splitOldestFirst(amount: number, bills: OpenBill[], firstId?: number): Record<number, number> {
  const order = [...bills.filter((b) => b.id === firstId), ...bills.filter((b) => b.id !== firstId)]
  let left = Math.round(amount * 100)
  const out: Record<number, number> = {}
  for (const bill of order) {
    const take = Math.max(0, Math.min(left, Math.round(bill.balance * 100)))
    out[bill.id] = take / 100
    left -= take
  }
  return out
}

/** Line and total preview for the bill form (display only; the server works out the real GST). */
export function previewLine(quantity: number, rate: number, gstPercent: number): { taxable: number; gst: number; amount: number } {
  const taxable = Math.round(quantity * rate * 100) / 100
  const gst = Math.round(taxable * gstPercent) / 100
  return { taxable, gst, amount: Math.round((taxable + gst) * 100) / 100 }
}

/** Everything that shows money owed or paid is fetched again after a bill or payment changes. */
export async function refreshPayables(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: BILLS_KEY }),
    queryClient.invalidateQueries({ queryKey: SUPPLIER_PAYMENTS_KEY }),
    queryClient.invalidateQueries({ queryKey: PAYABLES_KEY }),
    queryClient.invalidateQueries({ queryKey: ['records'] }),
  ])
}
