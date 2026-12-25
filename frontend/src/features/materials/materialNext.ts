import type { NextStepState } from '../../shared/ui'
import type { Material } from './materialsApi'

type Facts = Pick<Material, 'isActive' | 'isLow' | 'minimumStock' | 'openOrderStatus' | 'openOrderId' | 'openOrderNumber' | 'canEdit'>
type Right = 'create' | 'edit' | 'approve'

/**
 * The material's next-step line (task G.6). Low stock that is already on a purchase order is not ordered twice: that order is
 * finished, approved or sent first, then the goods are waited for. `may` and `who`: the Purchase orders rights.
 */
export function materialNext(m: Facts, may: Record<Right, boolean>, who: Record<Right, string>): { state: NextStepState; main: 'order' | 'openOrder' | null } {
  const done = (text: string) => ({ state: { kind: 'done', text } as const, main: null })
  if (!m.isActive) return { state: { kind: 'stopped', text: 'This material is switched off.' }, main: null }
  if (m.minimumStock === null) return done(m.canEdit ? 'No minimum stock is set. Add one with Edit to be told when it runs low.' : 'No minimum stock is set.')
  if (!m.isLow) return done('Stock is enough.')
  const order = m.openOrderNumber ? `purchase order ${m.openOrderNumber}` : 'the purchase order for it'
  const step = (right: Right, text: string, main: 'order' | 'openOrder') =>
    may[right] && (main === 'order' || m.openOrderId !== null)
      ? { state: { kind: 'next', text: `stock is low; ${text}` } as const, main }
      : { state: { kind: 'waiting', who: who[right], text: `stock is low; ${text}` } as const, main: null }
  switch (m.openOrderStatus) {
    case null: return step('create', 'order more', 'order')
    case 'Draft': return step('edit', `finish ${order}`, 'openOrder')
    case 'PendingApproval': return step('approve', `approve ${order}`, 'openOrder')
    case 'Approved': return step('edit', `send ${order} to the supplier`, 'openOrder')
    case 'Sent':
    case 'PartReceived':
      return { state: { kind: 'waiting', who: 'the goods', text: `stock is low, and more is coming on ${m.openOrderNumber ? order : 'a purchase order'}` }, main: null }
  }
}
