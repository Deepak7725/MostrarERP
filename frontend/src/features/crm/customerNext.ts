import type { NextStepState } from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'

export type CustomerStep = 'useCredit' | 'receive' | 'newDesign' | 'newQuotation'

/**
 * The customer's next-step line and its main button (task G.6): money past its due date first, then new work.
 * Free `credit` goes on the overdue invoice before they are asked for money (task H.3). `overdue`: null when this person may not see the money. `who.newDesign`: no entry means the Site designer is off.
 */
export function customerNext(
  c: { isActive: boolean; overdue: number | null; credit?: number }, can: Record<CustomerStep, boolean>, who: { receive: string; newDesign?: string; newQuotation: string },
): { state: NextStepState; main: CustomerStep | null } {
  const overdue = c.overdue ?? 0
  const receive = `receive the ${formatINR(overdue)} that is overdue`
  if (overdue > 0 && can.useCredit && c.credit) {
    return { state: { kind: 'next', text: `use the customer's credit of ${formatINR(c.credit)} on the overdue invoice` }, main: 'useCredit' }
  }
  if (overdue > 0 && can.receive) return { state: { kind: 'next', text: receive }, main: 'receive' }
  if (!c.isActive) return { state: { kind: 'stopped', text: 'This customer is switched off.' }, main: null }
  if (can.newDesign) return { state: { kind: 'next', text: 'start a shop design for new work' }, main: 'newDesign' }
  if (can.newQuotation) return { state: { kind: 'next', text: 'make a quotation for new work' }, main: 'newQuotation' }
  if (overdue > 0) return { state: { kind: 'waiting', who: who.receive, text: receive }, main: null }
  if (c.overdue === 0) return { state: { kind: 'done', text: 'No payment is overdue.' }, main: null }
  return who.newDesign
    ? { state: { kind: 'waiting', who: who.newDesign, text: 'start a shop design for new work' }, main: null }
    : { state: { kind: 'waiting', who: who.newQuotation, text: 'make a quotation for new work' }, main: null }
}
