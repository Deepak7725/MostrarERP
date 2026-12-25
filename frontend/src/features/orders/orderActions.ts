import type { NextStepState } from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import { creditText } from '../receipts/receiptRules'
import type { Order } from './ordersApi'

/**
 * Same keys as SalesOrderService.Steps on the server. Known only here: `start` (jobCard and job in one tap, task G.2) and `fit`
 * (planVisit and openVisit in one box, task G.5), and `useCredit`, which whoever may receive also does (task H.3).
 */
export type OrderStep = 'resume' | 'useCredit' | 'receive' | 'start' | 'jobCard' | 'job' | 'openChallan' | 'challan' | 'invoice' | 'fit' | 'planVisit' | 'openVisit' | 'refund'

/** Fixed order of the buttons beside the main one, so they never swap places. */
const STEPS: OrderStep[] = ['resume', 'useCredit', 'receive', 'jobCard', 'job', 'openChallan', 'challan', 'invoice', 'fit', 'planVisit', 'openVisit', 'refund']

type AdvanceMoney = Pick<Order, 'advanceRequired' | 'advanceReceived' | 'leftToReceive'>
type OrderFacts = Pick<Order, 'status' | 'installationRequired' | 'progress' | 'creditAvailable'> & AdvanceMoney

/** The advance still to come: never more than the customer still owes, as they may have paid on the invoice instead. */
export const advanceDue = (o: AdvanceMoney): number =>
  Math.max(Math.min(o.advanceRequired - o.advanceReceived, o.leftToReceive), 0)

/** What is still open on the order, most urgent first, whoever does it. Goods go out before the bill. */
function openSteps(o: OrderFacts): OrderStep[] {
  const p = o.progress
  if (o.status === 'OnHold') return ['resume']
  if (o.status === 'Cancelled') return p.refundDue > 0 ? ['refund'] : []
  if (o.status === 'Closed') return []
  const credit = o.creditAvailable > 0 && 'useCredit' // always before 'receive': nobody asks the customer for money twice
  const making = o.status === 'Confirmed' || o.status === 'InProduction'
  const steps: (OrderStep | false)[] = [
    advanceDue(o) > 0 && credit,
    advanceDue(o) > 0 && 'receive',
    making && (p.jobs === 0 ? 'jobCard' : 'job'),
    o.status === 'Ready' && (p.challanId === null ? 'challan' : 'openChallan'),
    !making && p.leftToBill && 'invoice',
    o.status === 'Dispatched' && o.installationRequired && !p.installationDone && (p.installationId === null ? 'planVisit' : 'openVisit'),
    !making && o.leftToReceive > 0 && credit,
    !making && o.leftToReceive > 0 && 'receive',
  ]
  return [...new Set(steps.filter((s) => s !== false))]
}

function stepText(step: OrderStep, o: OrderFacts): string {
  switch (step) {
    case 'resume': return 'resume the order to carry on'
    case 'useCredit': {
      const advance = advanceDue(o)
      const due = advance || o.leftToReceive // the rest of the credit stays free, for the invoice
      return creditText(o.creditAvailable, due, due, advance > 0 ? 'advance' : 'balance')
    }
    case 'receive': {
      const advance = advanceDue(o)
      return advance > 0 ? `receive the advance of ${formatINR(advance)}` : `receive the balance of ${formatINR(o.leftToReceive)}`
    }
    case 'start': return o.progress.jobs === 0 ? 'start the work; one job card is made for the whole order' : 'start the work'
    case 'jobCard': return 'make the job card for the workshop'
    case 'job': return o.status === 'Confirmed' ? 'start the work' : o.progress.jobsLeft > 1 ? `finish the ${o.progress.jobsLeft} jobs in the workshop` : 'finish the job in the workshop'
    case 'challan': return 'make the challan to send the goods'
    case 'openChallan': return 'send the goods; the challan is made'
    case 'invoice': return 'make the invoice'
    case 'planVisit': return 'plan the installation'
    case 'fit': return 'fit it at the shop, then add a photo and who signed'
    case 'openVisit': return 'fit it at the shop'
    case 'refund': return `give back ${formatINR(o.progress.refundDue)} to the customer and mark it refunded`
  }
}

/**
 * The order's next-step line, its button and the other steps this person can take now (task G.1).
 * `can`: the right and the moment for each step. `doers`: who may do it, from the server; no entry means that module is off.
 */
export function orderNext(o: OrderFacts, can: Record<OrderStep, boolean>, doers: Partial<Record<OrderStep, string>>): { state: NextStepState; main: OrderStep | null; others: OrderStep[] } {
  const doer = (s: OrderStep) => doers[s === 'useCredit' ? 'receive' : s]
  const open = openSteps(o).filter(doer)
  // One tap makes the job card (or takes the only one) and starts it. The server starts no job before the advance is in.
  const oneTap = can.start && o.status === 'Confirmed' && o.progress.jobs <= 1
  const starts = (s: OrderStep) => s === 'job' || (s === 'jobCard' && oneTap)
  const tooEarly = o.status === 'Confirmed' && advanceDue(o) > 0
  const may = (s: OrderStep) => can[s] && !(s === 'job' && tooEarly)
  const step = open.find((s) => may(s) && !(tooEarly && starts(s))) ?? null
  const visit = (s: OrderStep) => s === 'planVisit' || s === 'openVisit'
  const main = step && oneTap && starts(step) ? 'start' : step && can.fit && visit(step) ? 'fit' : step
  const extra: OrderStep[] = ['useCredit', 'receive', 'jobCard', 'invoice']
  const others = STEPS.filter((s) => s !== main && may(s) && (open.includes(s) || extra.includes(s) || (s === 'fit' && open.some(visit))))
  const first = open[0]
  const state: NextStepState = main ? { kind: 'next', text: stepText(main, o) }
    : first ? { kind: 'waiting', who: doer(first) ?? '', text: stepText(first, o) }
    : o.status === 'Cancelled' ? { kind: 'stopped', text: 'This order was cancelled.' }
    : o.status === 'Closed' ? { kind: 'done', text: 'The order is sent, billed and paid.' }
    // Nothing open here and still not closed: an invoice has a balance of its own (rounding, or money set against another one).
    : o.status === 'Ready' ? { kind: 'done', text: 'The order is billed and paid.' }
    : { kind: 'waiting', who: doers.receive ?? 'the Owner', text: 'settle its invoices (Invoices tab), then the order closes by itself' }
  return { state, main, others }
}
