import type { NextStepState } from '../../shared/ui'
import type { Quotation } from './quotationsApi'

export type QuotationStep = 'edit' | 'askOwner' | 'send' | 'approveDiscount' | 'tellOwner' | 'yes' | 'approvedOnly' | 'order' | 'revise' | 'openOrder' | 'openNewest'

type Facts = Pick<Quotation, 'status' | 'canSend' | 'needsApproval' | 'canApprove' | 'canRecordAnswer' | 'canRevise' | 'orderId' | 'totals' | 'turnedDownReason'>

/** "Customer said yes" makes the order in one save (task G.3): from a Draft inside the person's limit, or a sent one without an answer. */
export const canSayYes = (q: Facts, mayOrder: boolean) =>
  mayOrder && (q.canRecordAnswer || (q.status === 'Draft' && q.canSend && !q.needsApproval))

/**
 * The quotation's next-step line and its main button (task G.3, the same idea as orderNext).
 * `doers`: who may do it, from the server (QuotationService.Steps); no entry means that module is off.
 */
export function quotationNext(
  q: Facts, may: { edit: boolean; order: boolean }, doers: Partial<Record<'edit' | 'approve' | 'order', string>>,
): { state: NextStepState; main: QuotationStep | null } {
  const next = (main: QuotationStep, text: string) => ({ state: { kind: 'next', text } as const, main })
  const waiting = (who: string | undefined, text: string, main: QuotationStep | null = null) => ({ state: { kind: 'waiting', who: who ?? 'the Owner', text } as const, main })
  const done = (text: string, main: QuotationStep | null = null) => ({ state: { kind: 'done', text } as const, main })
  const stopped = (text: string, main: QuotationStep | null = null) => ({ state: { kind: 'stopped', text } as const, main })
  const discount = `${q.totals.highestDiscountPercent}%`

  switch (q.status) {
    case 'Draft':
      if (!may.edit) return waiting(doers.edit, 'finish the quotation and send it')
      if (!q.canSend) return next('edit', 'add the items, then send it')
      if (q.needsApproval && q.turnedDownReason) return next('edit', `lower the discount of ${discount}; the Owner turned it down`)
      if (q.needsApproval) return next('askOwner', `ask the Owner; a discount of ${discount} is above your limit`)
      return next('send', 'send it to the customer')
    case 'PendingApproval':
      return q.canApprove
        ? next('approveDiscount', `allow the discount of ${discount}, or turn it down`)
        : waiting(doers.approve, `allow the discount of ${discount}; it cannot be sent until then`, may.edit ? 'tellOwner' : null)
    case 'Sent':
    case 'Expired':
      if (q.canRecordAnswer) {
        return next(may.order ? 'yes' : 'approvedOnly', q.status === 'Sent' ? 'record what the customer says' : 'it has expired; record a yes at the old price, or revise it')
      }
      if (q.canRevise) return next('revise', 'it expired before it was sent; make a new version')
      return waiting(doers.edit, q.status === 'Sent' ? 'record what the customer says' : 'it has expired; make a new version')
    case 'Approved':
      if (may.order) return next('order', 'make the order')
      return doers.order ? waiting(doers.order, 'make the order') : done('The customer said yes.')
    case 'Converted':
      // It can be revised only once its order was cancelled.
      return q.canRevise ? stopped('Its order was cancelled. Use Revise if the customer still wants it.', q.orderId === null ? null : 'openOrder')
        : done('The order is made.', q.orderId === null ? null : 'openOrder')
    case 'Revised':
      return done('A newer version replaced this one.', 'openNewest')
    case 'Rejected':
      return stopped('The customer said no. Use Revise to offer a new price.')
  }
}
