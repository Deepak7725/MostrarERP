import { SCREENS, usePermission } from '../auth/permissions'
import type { OrderStep } from './orderActions'
import type { Order } from './ordersApi'

/** What this person may do on an order now: their rights and the order's own state. */
export function useOrderRights(): (o: Order) => Record<OrderStep, boolean> {
  const receive = usePermission(SCREENS.receipts, 'create')
  const makeCard = usePermission(SCREENS.jobCards, 'create')
  const move = usePermission(SCREENS.productionBoard, 'edit')
  const send = usePermission(SCREENS.dispatch, 'create')
  const editSend = usePermission(SCREENS.dispatch, 'edit')
  return (o) => {
    const jobCard = makeCard && (o.status === 'Confirmed' || o.status === 'InProduction')
    return {
      resume: o.canResume,
      useCredit: o.canUseCredit,
      receive: receive && o.status !== 'Cancelled' && o.status !== 'Closed' && o.leftToReceive > 0,
      // One card takes 1 to 100 components; any other order goes through the form.
      start: jobCard && move && o.lines.length > 0 && o.lines.length <= 100,
      jobCard,
      job: move,
      challan: send,
      openChallan: editSend,
      invoice: o.canInvoice,
      fit: editSend && (o.progress.installationId !== null || send),
      planVisit: send,
      openVisit: editSend,
      refund: receive,
    }
  }
}
