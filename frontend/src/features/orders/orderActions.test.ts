import { describe, expect, it } from 'vitest'
import { advanceDue, orderNext, type OrderStep } from './orderActions'
import type { Order, OrderProgress, OrderStatus } from './ordersApi'

type Facts = Parameters<typeof orderNext>[0]
const ALL: OrderStep[] = ['resume', 'useCredit', 'receive', 'start', 'jobCard', 'job', 'openChallan', 'challan', 'invoice', 'fit', 'planVisit', 'openVisit', 'refund']
const rights = (...steps: OrderStep[]) => Object.fromEntries(ALL.map((s) => [s, steps.includes(s)])) as Record<OrderStep, boolean>
const doers: Record<Exclude<OrderStep, 'start' | 'fit' | 'useCredit'>, string> = {
  resume: 'Salesperson', receive: 'Accounts', jobCard: 'the Owner', job: 'the Owner', openChallan: 'the Owner', challan: 'the Owner',
  invoice: 'Accounts', planVisit: 'the Owner', openVisit: 'the Owner', refund: 'Accounts',
}
const owner = rights(...ALL)
const accounts = rights('useCredit', 'receive', 'invoice', 'refund')
const sales = rights('resume')

const due = { advanceRequired: 500, advanceReceived: 0, leftToReceive: 1000 }
const paid = { advanceRequired: 500, advanceReceived: 500, leftToReceive: 500 }
const settled = { advanceRequired: 500, advanceReceived: 1000, leftToReceive: 0 }
const progress: OrderProgress = { jobs: 1, jobsLeft: 1, jobId: 4, challanId: null, installationId: null, installationDone: false, leftToBill: true, refundDue: 0 }
const order = (status: OrderStatus, more: Partial<Order> = {}, p: Partial<OrderProgress> = {}): Facts =>
  ({ status, installationRequired: false, creditAvailable: 0, ...paid, ...more, progress: { ...progress, ...p } })
/** "main button | the line", as each person sees it. */
const sees = (o: Facts, can: Record<OrderStep, boolean>) => {
  const { state, main } = orderNext(o, o.creditAvailable > 0 ? can : { ...can, useCredit: false }, doers)
  return `${main ?? '-'} | ${state.kind === 'waiting' ? `Waiting for ${state.who}` : state.kind}: ${state.text}`
}

describe('what is next on an order', () => {
  const sent = { jobsLeft: 0, jobId: null }
  it.each<[string, Facts, string, string, string]>([
    ['advance due', order('Confirmed', due, { jobs: 0 }),
      'receive | next: receive the advance of ₹500.00', 'receive | next: receive the advance of ₹500.00', '- | Waiting for Accounts: receive the advance of ₹500.00'],
    ['advance in, no job card', order('Confirmed', {}, { jobs: 0, jobsLeft: 0, jobId: null }),
      'start | next: start the work; one job card is made for the whole order', '- | Waiting for the Owner: make the job card for the workshop', '- | Waiting for the Owner: make the job card for the workshop'],
    ['job card made, not started', order('Confirmed'),
      'start | next: start the work', '- | Waiting for the Owner: start the work', '- | Waiting for the Owner: start the work'],
    ['in production', order('InProduction'),
      'job | next: finish the job in the workshop', '- | Waiting for the Owner: finish the job in the workshop', '- | Waiting for the Owner: finish the job in the workshop'],
    ['in production, three jobs left', order('InProduction', {}, { jobs: 4, jobsLeft: 3, jobId: null }),
      'job | next: finish the 3 jobs in the workshop', '- | Waiting for the Owner: finish the 3 jobs in the workshop', '- | Waiting for the Owner: finish the 3 jobs in the workshop'],
    ['ready', order('Ready', {}, sent),
      'challan | next: make the challan to send the goods', 'invoice | next: make the invoice', '- | Waiting for the Owner: make the challan to send the goods'],
    ['ready, challan made', order('Ready', {}, { ...sent, challanId: 9 }),
      'openChallan | next: send the goods; the challan is made', 'invoice | next: make the invoice', '- | Waiting for the Owner: send the goods; the challan is made'],
    ['sent, to bill', order('Dispatched', {}, sent),
      'invoice | next: make the invoice', 'invoice | next: make the invoice', '- | Waiting for Accounts: make the invoice'],
    ['sent and billed, to fit', order('Dispatched', { installationRequired: true }, { ...sent, leftToBill: false }),
      'fit | next: fit it at the shop, then add a photo and who signed', 'receive | next: receive the balance of ₹500.00', '- | Waiting for the Owner: plan the installation'],
    ['visit planned', order('Dispatched', { installationRequired: true, ...settled }, { ...sent, leftToBill: false, installationId: 3 }),
      'fit | next: fit it at the shop, then add a photo and who signed', '- | Waiting for the Owner: fit it at the shop', '- | Waiting for the Owner: fit it at the shop'],
    ['fitted, balance open', order('Installed', { installationRequired: true }, { ...sent, leftToBill: false, installationId: 3, installationDone: true }),
      'receive | next: receive the balance of ₹500.00', 'receive | next: receive the balance of ₹500.00', '- | Waiting for Accounts: receive the balance of ₹500.00'],
    ['closed', order('Closed', settled, { ...sent, leftToBill: false }),
      '- | done: The order is sent, billed and paid.', '- | done: The order is sent, billed and paid.', '- | done: The order is sent, billed and paid.'],
    ['on hold', order('OnHold', due),
      'resume | next: resume the order to carry on', '- | Waiting for Salesperson: resume the order to carry on', 'resume | next: resume the order to carry on'],
    ['cancelled', order('Cancelled'),
      '- | stopped: This order was cancelled.', '- | stopped: This order was cancelled.', '- | stopped: This order was cancelled.'],
    ['cancelled, money to give back', order('Cancelled', {}, { refundDue: 500 }),
      'refund | next: give back ₹500.00 to the customer and mark it refunded', 'refund | next: give back ₹500.00 to the customer and mark it refunded', '- | Waiting for Accounts: give back ₹500.00 to the customer and mark it refunded'],
    ['an invoice with a balance of its own', order('Dispatched', settled, { ...sent, leftToBill: false }),
      '- | Waiting for Accounts: settle its invoices (Invoices tab), then the order closes by itself', '- | Waiting for Accounts: settle its invoices (Invoices tab), then the order closes by itself', '- | Waiting for Accounts: settle its invoices (Invoices tab), then the order closes by itself'],
  ])('%s: Owner, Accounts, Salesperson', (_, o, forOwner, forAccounts, forSales) => {
    expect([sees(o, owner), sees(o, accounts), sees(o, sales)]).toEqual([forOwner, forAccounts, forSales])
  })

  it('one tap starts the work only for who may make the card and start it (task G.2)', () => {
    const none = order('Confirmed', {}, { jobs: 0, jobsLeft: 0, jobId: null })
    expect(sees(none, rights('jobCard'))).toBe('jobCard | next: make the job card for the workshop')
    expect(sees(order('Confirmed'), rights('job'))).toBe('job | next: start the work')
    expect(sees(order('Confirmed', {}, { jobs: 3, jobsLeft: 3, jobId: null }), owner)).toBe('job | next: start the work')
    expect(orderNext(none, { ...owner, resume: false, refund: false, useCredit: false }, doers).others).toEqual(['receive', 'jobCard', 'invoice'])
    // The advance is due and someone else receives it: wait, but parts may be prepared.
    const early = orderNext(order('Confirmed', due, { jobs: 0 }), rights('start', 'jobCard', 'job'), doers)
    expect(early).toMatchObject({ main: null, others: ['jobCard'], state: { kind: 'waiting', who: 'Accounts' } })
  })

  it('no job starts before the advance is in; a job card may be made', () => {
    const workshop = rights('jobCard', 'job')
    expect(sees(order('Confirmed', due, { jobs: 0 }), workshop)).toBe('jobCard | next: make the job card for the workshop')
    expect(sees(order('Confirmed', due), workshop)).toBe('- | Waiting for Accounts: receive the advance of ₹500.00')
    expect(sees(order('InProduction', due), workshop)).toBe('job | next: finish the job in the workshop')
  })

  it('keeps the other steps beside it, always in the same order', () => {
    const can = { ...owner, resume: false, refund: false, useCredit: false }
    expect(orderNext(order('Confirmed', due, { jobs: 0 }), can, doers).others).toEqual(['jobCard', 'invoice'])
    expect(orderNext(order('InProduction'), can, doers).others).toEqual(['receive', 'jobCard', 'invoice'])
    expect(orderNext(order('Ready', due, sent), { ...can, jobCard: false }, doers)).toMatchObject({ main: 'receive', others: ['challan', 'invoice'] })
    expect(orderNext(order('Dispatched', { installationRequired: true }, sent), { ...can, jobCard: false }, doers).others).toEqual(['receive', 'fit', 'planVisit'])
    // Billed: Fitted is the main button, and a visit can still be planned or opened beside it (task G.5).
    const billed = { ...sent, leftToBill: false }
    expect(orderNext(order('Dispatched', { installationRequired: true, ...settled }, billed), { ...can, receive: false, invoice: false, jobCard: false }, doers)).toMatchObject({ main: 'fit', others: ['planVisit'] })
    expect(orderNext(order('Dispatched', { installationRequired: true, ...settled }, { ...billed, installationId: 3 }), { ...can, receive: false, invoice: false, jobCard: false }, doers)).toMatchObject({ main: 'fit', others: ['openVisit'] })
    expect(sees(order('Dispatched', { installationRequired: true }, billed), rights('planVisit'))).toBe('planVisit | next: plan the installation')
  })

  describe('the customer has free credit (task H.3)', () => {
    it('it goes in before anyone asks them for money, with the rupees', () => {
      const advance = "use ₹500.00 of the customer's credit for the advance"
      const early = order('Confirmed', { ...due, creditAvailable: 800 }, { jobs: 0 })
      expect(sees(early, owner)).toBe(`useCredit | next: ${advance}`)
      expect(sees(early, accounts)).toBe(`useCredit | next: ${advance}`)
      expect(sees(early, sales)).toBe(`- | Waiting for Accounts: ${advance}`)
      expect(orderNext(early, accounts, doers).others).toEqual(['receive', 'invoice'])
      expect(sees(order('Confirmed', { ...due, creditAvailable: 200 }), owner)).toBe("useCredit | next: use ₹200.00 of the customer's credit for the advance; ₹300.00 is still to receive after that")
    })

    it('and for the balance, never above what is left', () => {
      const billed = { ...sent, leftToBill: false }
      expect(sees(order('Installed', { creditAvailable: 900 }, billed), accounts)).toBe("useCredit | next: use ₹500.00 of the customer's credit for the balance")
      expect(sees(order('Dispatched', { creditAvailable: 900 }, sent), accounts)).toBe('invoice | next: make the invoice')
    })

    it('work goes on meanwhile, and a settled order asks nothing', () => {
      expect(orderNext(order('InProduction', { creditAvailable: 900 }), { ...owner, resume: false, refund: false }, doers)).toMatchObject({ main: 'job', others: ['useCredit', 'receive', 'jobCard', 'invoice'] })
      expect(sees(order('Closed', { ...settled, creditAvailable: 900 }), owner)).toMatch(/^- \| done/)
    })
  })

  it('waits for nobody when no role may dispatch', () => {
    const { challan: _, openChallan: __, planVisit: ___, openVisit: ____, ...rest } = doers
    expect(orderNext(order('Ready', {}, sent), sales, rest).state).toEqual({ kind: 'waiting', who: 'Accounts', text: 'make the invoice' })
    expect(orderNext(order('Ready', settled, { ...sent, leftToBill: false }), sales, rest).state.kind).toBe('done')
  })

  it('asks for no advance once the invoice was paid instead', () => {
    const o = { advanceRequired: 500, advanceReceived: 0, leftToReceive: 0 }
    expect(advanceDue(o)).toBe(0)
    expect(advanceDue({ ...o, leftToReceive: 200 })).toBe(200)
  })
})
