import { describe, expect, it } from 'vitest'
import type { QuotationStatus } from '../quotations/quotationsApi'
import { designButtons, designNext, hasLinesToQuote } from './designActions'
import type { ShopDesignStatus } from './siteDesignsApi'

const none = { canEdit: false, canMakeQuotation: false, quotation: null, canRevise: false, canMarkShown: false, canDelete: false }
const quotation = { id: 7, number: 'QT/26-27/0007', versionNumber: 1, status: 'Sent' }

describe('the header buttons of a shop design', () => {
  it('leave out the main one, which stands in the next-step line', () => {
    const draft = { ...none, canEdit: true, canMakeQuotation: true, canRevise: true, canMarkShown: true, canDelete: true }
    expect(designButtons(draft, 'makeQuotation')).toEqual({ header: ['edit'], more: ['revise', 'markShown', 'print', 'join', 'delete'] })
    expect(designButtons(draft, 'edit')).toEqual({ header: ['makeQuotation'], more: ['revise', 'markShown', 'print', 'join', 'delete'] })
    expect(designButtons({ ...none, quotation, canRevise: true }, 'openQuotation')).toEqual({ header: ['revise'], more: ['print'] })
  })

  it('an older revision, view only: print; delete is only ever in More', () => {
    expect(designButtons(none, 'openNewest')).toEqual({ header: ['print'], more: [] })
    expect(designButtons({ ...none, canDelete: true }, null)).toEqual({ header: ['print'], more: ['delete'] })
  })

  it('a shop takes counters while it can be edited; a counter goes into a shop, is copied or kept for everyone (tasks K.4, K.6)', () => {
    const counter = { ...none, canEdit: true, canChangeParty: true, isCounter: true }
    expect(designButtons(counter, 'edit', true)).toEqual({ header: ['print'], more: ['join', 'copy', 'addReady', 'changeParty'] })
    expect(designButtons(counter, 'edit', false)).toEqual({ header: ['print'], more: ['changeParty'] })
    expect(designButtons({ ...counter, isShared: true, canChangeParty: false }, 'copy', true)).toEqual({ header: ['edit'], more: ['print', 'join'] })
    expect(designButtons(none, null, true)).toEqual({ header: ['print'], more: [] })
  })
})

describe('what is next on a shop design (task G.6)', () => {
  const all = { editQuote: true, approve: true, order: true }
  const nobody = { editQuote: false, approve: false, order: false }
  const who = { design: 'Salesperson', quote: 'Salesperson', editQuote: 'Salesperson', approve: 'the Owner', order: 'Salesperson' }
  const d = (status: ShopDesignStatus, more: Partial<Parameters<typeof designNext>[0]> = {}) => ({ ...none, status, ...more })
  const sees = (...[facts, ready, may]: [Parameters<typeof designNext>[0], boolean, typeof all]) => {
    const { state, main } = designNext(facts, ready, may, who)
    return `${main ?? '-'} | ${state.kind === 'waiting' ? `Waiting for ${state.who}` : state.kind}`
  }

  it('keeps designing until there is something to quote', () => {
    const draft = d('Draft', { canEdit: true, canRevise: true, canMakeQuotation: true })
    expect(sees(draft, false, all)).toBe('edit | next')
    expect(sees(draft, true, all)).toBe('makeQuotation | next')
    expect(sees(d('ShownToCustomer', { canRevise: true, canMakeQuotation: true }), false, all)).toBe('revise | next')
    expect(sees(d('Draft'), true, nobody)).toBe('- | Waiting for Salesperson')
  })

  it('a ready-made counter is copied for a customer (task K.4)', () => {
    const shared = d('Draft', { isCounter: true, isShared: true, canEdit: true })
    expect(designNext(shared, true, { ...all, create: true }, who).main).toBe('copy')
    expect(sees(shared, true, nobody)).toBe('- | done')
  })

  it('then follows the quotation', () => {
    const quoted = (status: QuotationStatus, canMakeQuotation = false) => d('Quoted', { quotation: { ...quotation, status }, canMakeQuotation })
    expect(sees(quoted('PendingApproval'), true, { ...all, approve: false })).toBe('openQuotation | Waiting for the Owner')
    expect(sees(quoted('Sent'), true, all)).toBe('openQuotation | next')
    expect(sees(quoted('Converted'), true, all)).toBe('openQuotation | done')
    expect(sees(quoted('Converted', true), true, all)).toBe('makeQuotation | next')
  })

  it('a revision made after the quotation: finish the changes first', () => {
    const rev2 = (status: QuotationStatus, more = {}) => d('Draft', { canEdit: true, canRevise: true, quotation: { ...quotation, status }, ...more })
    const text = (facts: Parameters<typeof designNext>[0]) => designNext(facts, true, all, who).state.text
    expect(sees(rev2('Sent'), true, all)).toBe('edit | next')
    expect(text(rev2('Sent'))).toBe('finish the changes, then use Update quotation on the quotation')
    expect(text(rev2('Converted'))).toBe('finish the changes; the order already made does not change')
    expect(text(rev2('Converted', { canMakeQuotation: true }))).toBe('finish the changes, then use Make quotation')
    expect(sees(rev2('Sent', { canEdit: false }), true, nobody)).toBe('openQuotation | Waiting for Salesperson')
    expect(designButtons(rev2('Sent') as Parameters<typeof designButtons>[0], 'edit').header).toEqual(['openQuotation'])
    expect(text(d('ShownToCustomer', { quotation }))).toBe('check the quotation; it offers Update quotation if the design changed')
  })

  it('has a line in every status, whoever looks', () => {
    const statuses: Record<ShopDesignStatus, true> = { Draft: true, Superseded: true, ShownToCustomer: true, Quoted: true }
    const quotes: Record<QuotationStatus, true> = { Draft: true, PendingApproval: true, Sent: true, Approved: true, Converted: true, Revised: true, Expired: true, Rejected: true }
    for (const status of Object.keys(statuses) as ShopDesignStatus[]) {
      for (const quote of [null, ...Object.keys(quotes)]) {
        for (const may of [all, nobody]) {
          for (const ready of [true, false]) {
            const yes = may === all
            const { state, main } = designNext(d(status, { canEdit: yes && status === 'Draft', canRevise: yes, canMakeQuotation: yes && !quote, quotation: quote ? { ...quotation, status: quote } : null }), ready, may, who)
            expect(state.text).not.toBe('')
            if (state.kind === 'next') expect(main).not.toBeNull()
          }
        }
      }
    }
  })

  it('counts props, bases, trays and backdrops, the theme’s too', () => {
    const unit = { placements: [], bases: [], trays: [], backdropId: null }
    expect(hasLinesToQuote([], 3)).toBe(false)
    expect(hasLinesToQuote([unit], null)).toBe(false)
    expect(hasLinesToQuote([unit], 3)).toBe(true)
    expect(hasLinesToQuote([{ ...unit, backdropId: 3 }], null)).toBe(true)
    const look = { shelf: 1, backPanel: 'None' as const, backColourId: 4, backdropId: null, lit: null, depthMm: null }
    expect(hasLinesToQuote([{ ...unit, shelfLooks: [look] }], null)).toBe(false)
    expect(hasLinesToQuote([{ ...unit, shelfLooks: [{ ...look, backPanel: 'Fluted' }] }], null)).toBe(true)
  })
})
