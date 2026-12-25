import type { FinishedState, NextStepState } from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import { creditText } from '../receipts/receiptRules'
import type { Invoice, InvoiceLine } from './invoicesApi'

type Facts = Pick<Invoice, 'status' | 'canEdit' | 'canRaise' | 'canReceivePayment' | 'canUseCredit' | 'creditAvailable' | 'balance' | 'lines' | 'creditNotes' | 'totals'>

/** A billed line without its HSN/SAC code: the server refuses to raise it. */
export const missingHsn = (inv: Pick<Invoice, 'lines'>) => inv.lines.some((l) => l.quantity > 0 && !l.hsnCode)

/** What a Draft says beside a line about what was sent, only where the server knows it. `over`: more is billed than went out; it never stops the bill. */
export function sentNote(l: Pick<InvoiceLine, 'sent' | 'ordered' | 'leftToBill'>, quantity: number): { text: string; over: string | null } | null {
  if (l.sent === null) return null
  if (l.sent === 0) return { text: 'not sent yet', over: null }
  const billed = l.ordered - l.leftToBill
  const sentNotBilled = Math.max(0, l.sent - billed)
  const over = quantity <= sentNotBilled || Number.isNaN(quantity) ? null : billed > 0 ? `More than was sent: ${sentNotBilled} sent and not yet billed.` : 'More than was sent.'
  return { text: `${l.sent}\u00a0sent`, over }
}

/**
 * The invoice's next-step line and its main button (task G.6). `done`: nothing left here, so its line is the order's (OrderNextStep)
 * after this sentence. `dirty`: typed and not saved, so Raise waits (it bills what is saved).
 * `orderStatus`: undefined when the person may not see the order; a held or cancelled order cannot be invoiced.
 */
export function invoiceNext(
  inv: Facts, dirty: boolean, who: { raise: string; receive: string; resume: string }, orderStatus: string | undefined, mayResume: boolean,
): { state: NextStepState; main: 'raise' | 'credit' | 'pay' | 'openOrder' | null; done?: undefined } | { done: FinishedState } {
  const next = (main: 'raise' | 'credit' | 'pay' | 'openOrder', text: string) => ({ state: { kind: 'next', text } as const, main })
  const waiting = (doer: string, text: string) => ({ state: { kind: 'waiting', who: doer, text } as const, main: null })
  switch (inv.status) {
    case 'Draft':
      if (orderStatus === 'Cancelled') return { done: { kind: 'stopped', text: 'This draft cannot be raised any more.' } }
      if (orderStatus === 'OnHold') return mayResume ? next('openOrder', 'resume the order; it is on hold') : waiting(who.resume, 'resume the order; it is on hold')
      if (!inv.canEdit) return waiting(who.raise, 'check the invoice and raise it')
      if (dirty) return next('raise', 'save your changes, then raise it')
      if (!inv.canRaise) return next('raise', 'type the quantities to bill and save, then raise it')
      if (missingHsn(inv)) return next('raise', 'type the missing HSN/SAC codes and save, then raise it')
      return next('raise', 'check the quantities, then raise it')
    case 'Raised':
    case 'PartPaid': {
      // Task H.3: the customer's own money first, before anyone asks for more.
      if (inv.creditAvailable > 0) {
        const credit = creditText(inv.creditAvailable, inv.balance, inv.balance, 'balance')
        return inv.canUseCredit ? next('credit', credit) : waiting(who.receive, credit)
      }
      const text = `receive ${inv.status === 'PartPaid' ? 'the balance of ' : ''}${formatINR(inv.balance)}`
      return inv.canReceivePayment ? next('pay', text) : waiting(who.receive, text)
    }
    case 'Paid':
      if (inv.totals.grandTotal === 0) return { done: { kind: 'done', text: 'Nothing to pay: the invoice total is ₹0.' } }
      return { done: { kind: 'done', text: Math.round(inv.creditNotes.reduce((sum, n) => sum + n.amount, 0) * 100) >= Math.round(inv.totals.grandTotal * 100)
        ? 'The whole invoice is credited back.' : 'The invoice is paid.' } }
    case 'Cancelled':
      return { done: { kind: 'stopped', text: 'The invoice was cancelled.' } }
  }
}
