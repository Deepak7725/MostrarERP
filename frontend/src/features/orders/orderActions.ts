import type { Order } from './ordersApi'

export type OrderButton = 'resume' | 'receive' | 'jobCard' | 'challan' | 'invoice'

/** Fixed order of the header buttons, so the ones beside the main button never swap places. */
const BUTTONS: OrderButton[] = ['resume', 'receive', 'jobCard', 'challan', 'invoice']

type AdvanceMoney = Pick<Order, 'advanceRequired' | 'advanceReceived' | 'leftToReceive'>

/** The advance still to come: never more than the customer still owes, as they may have paid on the invoice instead. */
export const advanceDue = (o: AdvanceMoney): number =>
  Math.max(Math.min(o.advanceRequired - o.advanceReceived, o.leftToReceive), 0)

/** The order's main button (the next step) and the other steps the person can take now. */
export function orderButtons(
  o: Pick<Order, 'status'> & AdvanceMoney, can: Record<OrderButton, boolean>,
): { main: OrderButton | null; others: OrderButton[] } {
  const wanted: (OrderButton | false)[] = [
    'resume',
    advanceDue(o) > 0 && 'receive',
    o.status === 'Confirmed' && 'jobCard',
    'challan',
    'invoice',
    'receive',
  ]
  const main = wanted.find((b): b is OrderButton => b !== false && can[b]) ?? null
  return { main, others: BUTTONS.filter((b) => b !== main && can[b]) }
}
