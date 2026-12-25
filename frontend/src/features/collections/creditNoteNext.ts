import type { FinishedState, NextStepState } from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import type { Order } from '../orders/ordersApi'
import type { CreditNote, CreditNoteStatus } from './collectionsApi'

/** A credit note itself: All done, or Stopped when cancelled (tasks G.6, H.5). `credit`: the part that did not fit the invoice's balance. */
export function creditNoteDone(status: CreditNoteStatus, credit: number): FinishedState {
  switch (status) {
    case 'Issued': return { kind: 'done', text: credit > 0 ? `The credit note is made. ${formatINR(credit)} of it went to the customer as credit.` : 'The credit note is made and taken off the invoice.' }
    case 'Cancelled': return { kind: 'stopped', text: 'The credit note was cancelled.' }
  }
}

/**
 * "Bill these goods again" (task H.4): the new invoice comes next. Null when there is nothing to bill (now): the note is done, or its
 * order says what is next, such as using the credit on the new invoice. `order`: undefined when the person may not see it.
 */
export function creditNoteNext(
  note: Pick<CreditNote, 'status' | 'billAgain'>, order: Pick<Order, 'status' | 'canInvoice' | 'progress'> | undefined, whoInvoices: string,
): { state: NextStepState; main: 'invoice' | null } | null {
  if (note.status !== 'Issued' || !note.billAgain || !order?.progress.leftToBill || order.status === 'OnHold' || order.status === 'Cancelled') return null
  const text = 'make the invoice for what is left to bill on the order'
  return order.canInvoice ? { state: { kind: 'next', text }, main: 'invoice' } : { state: { kind: 'waiting', who: whoInvoices, text }, main: null }
}
