import type { NextStepState } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import type { SupplierBill, SupplierPayment } from './payablesApi'

/** The supplier bill's next-step line (task G.6). */
export function supplierBillNext(
  b: Pick<SupplierBill, 'status' | 'balance' | 'dueDate' | 'canPay'>, whoPays: string,
): { state: NextStepState; main: 'pay' | null } {
  switch (b.status) {
    case 'Open':
    case 'PartPaid': {
      const text = `pay the supplier ${formatINR(b.balance)}, due ${formatDate(b.dueDate)}`
      return b.canPay ? { state: { kind: 'next', text }, main: 'pay' } : { state: { kind: 'waiting', who: whoPays, text }, main: null }
    }
    case 'Paid':
      return { state: { kind: 'done', text: 'This bill is paid.' }, main: null }
    case 'Cancelled':
      return { state: { kind: 'stopped', text: 'This bill was cancelled.' }, main: null }
  }
}

/** A supplier payment is finished work; when it is cancelled its bills owe the money again. */
export function supplierPaymentNext(p: Pick<SupplierPayment, 'status' | 'amount' | 'supplier'>): NextStepState {
  switch (p.status) {
    case 'Paid': return { kind: 'done', text: `${formatINR(p.amount)} is paid to ${p.supplier}.` }
    case 'Cancelled': return { kind: 'stopped', text: 'This payment was cancelled. Its bills owe the money again.' }
  }
}
