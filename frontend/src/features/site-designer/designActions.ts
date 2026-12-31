import type { NextStepState } from '../../shared/ui'
import type { QuotationStatus } from '../quotations/quotationsApi'
import type { ShopDesign, ShopUnit } from './siteDesignsApi'

export type DesignAction = 'copy' | 'addReady' | 'changeParty' | 'join' | 'edit' | 'makeQuotation' | 'openQuotation' | 'revise' | 'markShown' | 'print' | 'delete'
type DesignMain = DesignAction | 'openNewest'

type NextFacts = Pick<ShopDesign, 'status' | 'canEdit' | 'canMakeQuotation' | 'canRevise' | 'quotation' | 'isCounter' | 'isShared'>

/** Make quotation has something to count (DesignQuoteLines on the server): a prop, base, tray, standing panel or backdrop, the theme's backdrop too. */
export const hasLinesToQuote = (units: Pick<ShopUnit, 'placements' | 'bases' | 'trays' | 'backdropId' | 'shelfLooks'>[], themeBackdropId: number | null) =>
  units.some((u) => u.placements.length > 0 || !!u.bases?.length || !!u.trays?.length || (u.backdropId ?? themeBackdropId) !== null || !!u.shelfLooks?.some((l) => l.backdropId !== null || l.backPanel !== 'None'))

/**
 * The design's next-step line and its main button (task G.6, the same idea as quotationNext). `ready`: hasLinesToQuote.
 * Once there is a quotation, the line is the quotation's. `may`: rights on quotations and orders. `who`: names after "Waiting for".
 */
export function designNext(
  d: NextFacts, ready: boolean, may: { editQuote: boolean; approve: boolean; order: boolean; create?: boolean }, who: Record<'design' | 'quote' | 'editQuote' | 'approve' | 'order', string>,
): { state: NextStepState; main: DesignMain | null } {
  const next = (main: DesignMain, text: string) => ({ state: { kind: 'next', text } as const, main })
  const waiting = (name: string, text: string, main: DesignMain | null = null) => ({ state: { kind: 'waiting', who: name, text } as const, main })
  const done = (text: string, main: DesignMain | null = null) => ({ state: { kind: 'done', text } as const, main })
  // Task K.4: a ready-made counter has no customer: it is copied for one.
  if (d.isShared) return may.create ? next('copy', 'copy it for a customer') : done('It is in the ready-made counters.')
  if (d.status === 'Superseded') return done('A newer revision replaced this one.', 'openNewest')

  if (d.quotation && (d.status === 'Draft' || d.status === 'ShownToCustomer')) {
    // A revision made after the quotation (its own would be Quoted): the quotation takes the changes with its Update quotation button,
    // unless it became an order; with that order cancelled, Make quotation does it.
    const ordered = d.quotation.status === 'Converted' && !d.canMakeQuotation
    if (d.status === 'Draft') {
      const text = ordered ? 'finish the changes; the order already made does not change'
        : `finish the changes, then use ${d.canMakeQuotation ? 'Make quotation' : 'Update quotation on the quotation'}`
      return d.canEdit ? next('edit', text) : waiting(who.design, text, 'openQuotation')
    }
    if (!ordered && !d.canMakeQuotation) {
      const text = 'check the quotation; it offers Update quotation if the design changed'
      return may.editQuote ? next('openQuotation', text) : waiting(who.editQuote, text, 'openQuotation')
    }
  }

  if (d.quotation) {
    // Its order was cancelled: Make quotation makes the next version.
    if (d.canMakeQuotation) return next('makeQuotation', 'its order was cancelled; make a new version of the quotation')
    const step = (can: boolean, name: string, text: string) => can ? next('openQuotation', text) : waiting(name, text, 'openQuotation')
    const status = d.quotation.status as QuotationStatus
    switch (status) {
      case 'Draft': return step(may.editQuote, who.editQuote, 'finish the quotation and send it')
      case 'PendingApproval': return step(may.approve, who.approve, 'allow the discount on the quotation, or turn it down')
      case 'Sent': return step(may.editQuote, who.editQuote, 'record what the customer says')
      case 'Expired': return step(may.editQuote, who.editQuote, 'the quotation has expired; open it to record a yes or make a new version')
      case 'Approved': return step(may.order, who.order, 'make the order')
      case 'Converted': return done('The order is made.', 'openQuotation')
      case 'Revised': return done('The quotation has a newer version.', 'openQuotation')
      case 'Rejected': return { state: { kind: 'stopped', text: 'The customer said no to the quotation.' }, main: 'openQuotation' }
    }
  }

  switch (d.status) {
    case 'Quoted':
      return done('The quotation is made.') // this person may not see it
    case 'Draft':
    case 'ShownToCustomer': {
      if (ready) return d.canMakeQuotation ? next('makeQuotation', 'make the quotation') : waiting(who.quote, 'make the quotation')
      const fill = d.isCounter ? 'put props on the shelves' : 'draw the shop and fill the units with props'
      if (d.canEdit) return next('edit', fill)
      return d.canRevise ? next('revise', `make a new revision and ${d.isCounter ? fill : 'fill the units with props'}`) : waiting(who.design, fill)
    }
  }
}

/** The design's header buttons and the rest for More, in one fixed order. The main one stands in the next-step line. Delete is only ever in More. */
export function designButtons(
  d: Pick<ShopDesign, 'canEdit' | 'canMakeQuotation' | 'quotation' | 'canRevise' | 'canMarkShown' | 'canDelete' | 'isCounter' | 'isShared' | 'canChangeParty'>, main: DesignMain | null, mayCreate = false,
): { header: DesignAction[]; more: DesignAction[] } {
  const wanted: (DesignAction | false)[] = [
    d.canEdit && 'edit',
    d.canMakeQuotation && 'makeQuotation',
    d.quotation !== null && 'openQuotation',
    d.canRevise && 'revise',
    d.canMarkShown && 'markShown',
    'print',
    // Tasks K.4 and K.6. A shop takes counters while it is a Draft; a counter goes into any shop.
    (d.isCounter ? mayCreate : d.canEdit) && 'join',
    !!d.isCounter && mayCreate && 'copy',
    !!d.isCounter && !d.isShared && mayCreate && 'addReady',
    !!d.canChangeParty && d.canEdit && 'changeParty',
  ]
  const actions = wanted.filter((a) => a !== false && a !== main) as DesignAction[]
  return { header: actions.slice(0, 1), more: [...actions.slice(1), ...(d.canDelete ? ['delete' as const] : [])] }
}
