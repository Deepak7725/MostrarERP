import type { NextStepState } from '../../shared/ui'
import type { GoodsReceipt, PurchaseOrder } from './purchaseApi'

export type PurchaseOrderStep = 'edit' | 'submit' | 'approve' | 'send' | 'receive'
type PoFacts = Pick<PurchaseOrder, 'status' | 'canEdit' | 'canSubmit' | 'willWaitForApproval' | 'returnedReason' | 'canApprove' | 'canReturn' | 'canSend' | 'canReceive'>

const next = <T extends string>(main: T, text: string): { state: NextStepState; main: T } => ({ state: { kind: 'next', text }, main })
const waiting = (who: string, text: string): { state: NextStepState; main: null } => ({ state: { kind: 'waiting', who, text }, main: null })
const done = (text: string): { state: NextStepState; main: null } => ({ state: { kind: 'done', text }, main: null })

/** The purchase order's next-step line and its main button (task G.6). `who`: who may do it when this person may not. */
export function purchaseOrderNext(po: PoFacts, who: Record<'edit' | 'approve' | 'receive', string>): { state: NextStepState; main: PurchaseOrderStep | null } {
  switch (po.status) {
    case 'Draft':
      if (po.canSubmit) {
        if (po.returnedReason) return next('submit', `correct it as asked (Edit), then ${po.willWaitForApproval ? 'send it for approval again' : 'approve it'}`)
        return po.willWaitForApproval
          ? next('submit', 'send it to the Owner for approval; the total is above your limit')
          : next('submit', 'check the lines, then approve it')
      }
      return po.canEdit ? next('edit', 'type the rates, then approve it') : waiting(who.edit, 'finish the order and approve it')
    case 'PendingApproval':
      if (po.canApprove) return next('approve', 'approve it, or return it to the person who made it')
      // They may approve, but not this much; the Owner always may.
      return po.canReturn ? waiting('the Owner', 'approve it; the total is above your limit') : waiting(who.approve, 'approve it; it cannot be sent until then')
    case 'Approved':
      return po.canSend ? next('send', 'send it to the supplier') : waiting(who.edit, 'send it to the supplier')
    case 'Sent':
      return po.canReceive ? next('receive', 'enter the goods when they come') : waiting(who.receive, 'enter the goods when they come')
    case 'PartReceived':
      return po.canReceive ? next('receive', 'enter the rest of the goods when they come') : waiting(who.receive, 'enter the rest of the goods when they come')
    case 'Received':
      return done('All the goods have come. The supplier’s bill is made from the goods receipt.')
    case 'Closed':
      return done('This order is closed.')
    case 'Cancelled':
      return { state: { kind: 'stopped', text: 'This order was cancelled.' }, main: null }
  }
}

export type GoodsReceiptStep = 'post' | 'edit' | 'bill' | 'delete'
type GrnFacts = Pick<GoodsReceipt, 'status' | 'canEdit' | 'canPost' | 'canDelete' | 'orderClosed' | 'isBilled'> & { lines: Pick<GoodsReceipt['lines'][number], 'acceptedQuantity'>[] }

/** The goods receipt's line and main button. `billsOff`: the Supplier bills module is switched off, so nobody makes a bill. */
export function goodsReceiptNext(
  g: GrnFacts, may: { bill: boolean; billsOff: boolean }, who: Record<'post' | 'bill' | 'delete', string>,
): { state: NextStepState; main: GoodsReceiptStep | null } {
  switch (g.status) {
    case 'Draft':
      if (g.orderClosed) {
        const text = 'delete this receipt; its purchase order takes no more goods'
        return g.canDelete ? next('delete', text) : waiting(who.delete, text)
      }
      if (g.canPost) return next('post', 'check the goods, then post them to stock; nothing is in stock yet')
      return g.canEdit ? next('edit', 'add what came') : waiting(who.post, 'check the goods and post them to stock')
    case 'Posted':
      if (!g.lines.some((l) => l.acceptedQuantity > 0)) return done('Everything was rejected, so there is nothing to bill.')
      if (g.isBilled) return done('The goods are in stock and the supplier’s bill is made.')
      if (may.billsOff) return done('The goods are in stock.')
      return may.bill ? next('bill', 'make the supplier’s bill') : waiting(who.bill, 'make the supplier’s bill; the goods are in stock')
  }
}
