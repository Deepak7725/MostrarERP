import { describe, expect, it } from 'vitest'
import { canSayYes, quotationNext } from './quotationNext'
import type { Quotation, QuotationStatus } from './quotationsApi'

type Facts = Parameters<typeof quotationNext>[0]
const q = (status: QuotationStatus, more: Partial<Quotation> = {}): Facts =>
  ({ status, canSend: false, needsApproval: false, canApprove: false, canRecordAnswer: false, canRevise: false, orderId: null, turnedDownReason: null, totals: { highestDiscountPercent: 12 } as Quotation['totals'], ...more })
const doers = { edit: 'Salesperson', approve: 'the Owner', order: 'Salesperson' }
const seller = { edit: true, order: true }
const viewer = { edit: false, order: false }
/** "main button | the line" */
const sees = (facts: Facts, may: typeof seller, who: Partial<typeof doers> = doers) => {
  const { state, main } = quotationNext(facts, may, who)
  return `${main ?? '-'} | ${state.kind === 'waiting' ? `Waiting for ${state.who}` : state.kind}: ${state.text}`
}

describe('what is next on a quotation', () => {
  it.each<[string, Facts, typeof seller, string]>([
    ['Draft, no items', q('Draft'), seller, 'edit | next: add the items, then send it'],
    ['Draft', q('Draft', { canSend: true }), seller, 'send | next: send it to the customer'],
    ['Draft above the limit', q('Draft', { canSend: true, needsApproval: true }), seller, 'askOwner | next: ask the Owner; a discount of 12% is above your limit'],
    ['Draft, turned down', q('Draft', { canSend: true, needsApproval: true, turnedDownReason: 'Too much' }), seller, 'edit | next: lower the discount of 12%; the Owner turned it down'],
    ['Draft, view only', q('Draft'), viewer, '- | Waiting for Salesperson: finish the quotation and send it'],
    ['Pending, salesperson', q('PendingApproval'), seller, 'tellOwner | Waiting for the Owner: allow the discount of 12%; it cannot be sent until then'],
    ['Pending, Owner', q('PendingApproval', { canApprove: true }), seller, 'approveDiscount | next: allow the discount of 12%, or turn it down'],
    ['Sent', q('Sent', { canRecordAnswer: true, canRevise: true }), seller, 'yes | next: record what the customer says'],
    ['Sent, may not make orders', q('Sent', { canRecordAnswer: true, canRevise: true }), { edit: true, order: false }, 'approvedOnly | next: record what the customer says'],
    ['Sent, view only', q('Sent'), viewer, '- | Waiting for Salesperson: record what the customer says'],
    ['Sent, then expired', q('Expired', { canRecordAnswer: true, canRevise: true }), seller, 'yes | next: it has expired; record a yes at the old price, or revise it'],
    ['Expired, never sent', q('Expired', { canRevise: true }), seller, 'revise | next: it expired before it was sent; make a new version'],
    ['Expired, view only', q('Expired'), viewer, '- | Waiting for Salesperson: it has expired; make a new version'],
    ['Approved', q('Approved', { canRevise: true }), seller, 'order | next: make the order'],
    ['Approved, may not make orders', q('Approved'), viewer, '- | Waiting for Salesperson: make the order'],
    ['Converted', q('Converted', { orderId: 7 }), seller, 'openOrder | done: The order is made.'],
    ['Converted, order cancelled', q('Converted', { orderId: 7, canRevise: true }), seller, 'openOrder | stopped: Its order was cancelled. Use Revise if the customer still wants it.'],
    ['Converted, order not theirs', q('Converted'), viewer, '- | done: The order is made.'],
    ['Revised', q('Revised'), seller, 'openNewest | done: A newer version replaced this one.'],
    ['Rejected', q('Rejected', { canRevise: true }), seller, '- | stopped: The customer said no. Use Revise to offer a new price.'],
  ])('%s', (_, facts, may, line) => expect(sees(facts, may)).toBe(line))

  it('waits for nobody when the Orders module is off', () => {
    expect(sees(q('Approved'), viewer, { edit: 'Salesperson' })).toBe('- | done: The customer said yes.')
  })

  it('offers Customer said yes from a Draft inside the limit and a sent one without an answer, to who may make orders', () => {
    const draft = q('Draft', { canSend: true })
    const facts = [draft, q('Draft'), q('Draft', { canSend: true, needsApproval: true }), q('Sent', { canRecordAnswer: true }), q('Sent'), q('Approved'), q('PendingApproval')]
    expect(facts.map((f) => canSayYes(f, true))).toEqual([true, false, false, true, false, false, false])
    expect(canSayYes(draft, false)).toBe(false)
  })
})
