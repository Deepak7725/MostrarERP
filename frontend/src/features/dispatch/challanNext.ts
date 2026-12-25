import type { FinishedState, NextStepState } from '../../shared/ui'
import type { Challan } from './dispatchApi'

type Facts = Pick<Challan, 'status' | 'canEdit' | 'canDispatch' | 'unpackedJob'>

/** The challan is finished with: its line is the order's (OrderNextStep) after this sentence. Mark delivered is optional. */
export function challanDone(c: Facts, orderStatus: string | undefined): FinishedState | null {
  switch (c.status) {
    case 'Ready': // may be edited but not sent, and every job is packed: the order was cancelled (ChallanService)
      return orderStatus === 'Cancelled' || (c.canEdit && !c.canDispatch && c.unpackedJob === null) ? { kind: 'stopped', text: 'These goods are not sent.' } : null
    case 'Dispatched': return { kind: 'done', text: 'The goods are sent.' }
    case 'Delivered': return { kind: 'done', text: 'The goods are delivered.' }
  }
}

/** The line and main button of a challan that is still to go (task G.6). `orderStatus`: undefined when the person may not see the order. */
export function challanNext(
  c: Facts, orderStatus: string | undefined, mayResume: boolean, who: { dispatch: string; resume: string },
): { state: NextStepState; main: 'dispatch' | 'edit' | 'openOrder' | null } {
  if (orderStatus === 'OnHold') {
    const text = 'resume the order; it is on hold'
    return mayResume ? { state: { kind: 'next', text }, main: 'openOrder' } : { state: { kind: 'waiting', who: who.resume, text }, main: null }
  }
  if (c.unpackedJob !== null) {
    const text = `finish job ${c.unpackedJob}, or edit the challan and take it off; it is no longer packed`
    return c.canEdit ? { state: { kind: 'next', text }, main: 'edit' } : { state: { kind: 'waiting', who: who.dispatch, text }, main: null }
  }
  return c.canDispatch
    ? { state: { kind: 'next', text: 'send the goods, then tap Dispatch' }, main: 'dispatch' }
    : { state: { kind: 'waiting', who: who.dispatch, text: 'send the goods' }, main: null }
}
