import type { NextStepState } from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import type { Invoice } from './invoicesApi'

type Facts = Pick<Invoice, 'status' | 'canEdit' | 'canRaise' | 'canReceivePayment' | 'balance' | 'lines'>

/** A billed line without its HSN/SAC code: the server refuses to raise it. */
export const missingHsn = (inv: Pick<Invoice, 'lines'>) => inv.lines.some((l) => l.quantity > 0 && !l.hsnCode)

/**
 * The invoice's next-step line and its main button (task G.6). `done`: nothing left here, so its line is the order's (OrderNextStep)
 * after this sentence. `dirty`: typed and not saved, so Raise waits (it bills what is saved).
 * `orderStatus`: undefined when the person may not see the order; a held or cancelled order cannot be invoiced.
 */
export function invoiceNext(
  inv: Facts, dirty: boolean, who: { raise: string; receive: string; resume: string }, orderStatus: string | undefined, mayResume: boolean,
): { state: NextStepState; main: 'raise' | 'pay' | 'openOrder' | null; done?: undefined } | { done: string } {
  const next = (main: 'raise' | 'pay' | 'openOrder', text: string) => ({ state: { kind: 'next', text } as const, main })
  const waiting = (doer: string, text: string) => ({ state: { kind: 'waiting', who: doer, text } as const, main: null })
  switch (inv.status) {
    case 'Draft':
      if (orderStatus === 'Cancelled') return { done: 'This draft cannot be raised any more.' }
      if (orderStatus === 'OnHold') return mayResume ? next('openOrder', 'resume the order; it is on hold') : waiting(who.resume, 'resume the order; it is on hold')
      if (!inv.canEdit) return waiting(who.raise, 'check the invoice and raise it')
      if (dirty) return next('raise', 'save your changes, then raise it')
      if (!inv.canRaise) return next('raise', 'type the quantities to bill and save, then raise it')
      if (missingHsn(inv)) return next('raise', 'type the missing HSN/SAC codes and save, then raise it')
      return next('raise', 'check the quantities, then raise it')
    case 'Raised':
    case 'PartPaid': {
      const text = `receive ${inv.status === 'PartPaid' ? 'the balance of ' : ''}${formatINR(inv.balance)}`
      return inv.canReceivePayment ? next('pay', text) : waiting(who.receive, text)
    }
    case 'Paid':
      return { done: 'The invoice is paid.' }
    case 'Cancelled':
      return { done: 'The invoice was cancelled.' }
  }
}
