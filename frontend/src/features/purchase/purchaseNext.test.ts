import { describe, expect, it } from 'vitest'
import type { GoodsReceiptStatus, PurchaseOrderStatus } from './purchaseApi'
import { goodsReceiptNext, purchaseOrderNext } from './purchaseNext'
import { lineOf } from './purchaseOrderSchema'

const who = { edit: 'Buyer', approve: 'the Owner', receive: 'Stores' }
const PO: Record<PurchaseOrderStatus, true> = { Draft: true, PendingApproval: true, Approved: true, Sent: true, PartReceived: true, Received: true, Closed: true, Cancelled: true }

/** As the server fills it in: all rights, or none. */
const po = (status: PurchaseOrderStatus, all: boolean) => ({
  status, returnedReason: null, willWaitForApproval: false,
  canEdit: all && status === 'Draft', canSubmit: all && status === 'Draft', canApprove: all && status === 'PendingApproval', canReturn: all && status === 'PendingApproval',
  canSend: all && status === 'Approved', canReceive: all && ['Approved', 'Sent', 'PartReceived'].includes(status),
})

describe('purchase order next step (task G.6)', () => {
  it('has a line in every status, for someone with every right and with none', () => {
    const lines = (all: boolean) => (Object.keys(PO) as PurchaseOrderStatus[]).map((s) => {
      const { state, main } = purchaseOrderNext(po(s, all), who)
      expect(state.text).not.toBe('')
      expect(main !== null).toBe(state.kind === 'next')
      return main ?? (state.kind === 'waiting' ? state.who : state.kind)
    })
    expect(lines(true)).toEqual(['submit', 'approve', 'send', 'receive', 'receive', 'done', 'done', 'stopped'])
    expect(lines(false)).toEqual(['Buyer', 'the Owner', 'Buyer', 'Stores', 'Stores', 'done', 'done', 'stopped'])
  })

  it('a returned order is corrected first; a limit too small waits for the Owner', () => {
    expect(purchaseOrderNext({ ...po('Draft', true), returnedReason: 'Too dear' }, who)).toMatchObject({ main: 'submit', state: { text: 'correct it as asked (Edit), then approve it' } })
    expect(purchaseOrderNext({ ...po('Draft', true), returnedReason: 'Too dear', willWaitForApproval: true }, who).state.text).toContain('again')
    expect(purchaseOrderNext({ ...po('Draft', true), returnedReason: 'Too dear', canSubmit: false }, who).main).toBe('edit')
    expect(purchaseOrderNext({ ...po('Draft', true), canSubmit: false }, who).main).toBe('edit')
    expect(purchaseOrderNext({ ...po('Draft', true), willWaitForApproval: true }, who).state.text).toContain('the Owner')
    expect(purchaseOrderNext({ ...po('PendingApproval', true), canApprove: false }, { ...who, approve: 'Buyer' }).state).toMatchObject({ kind: 'waiting', who: 'the Owner' })
  })
})

describe('goods receipt next step (task G.6)', () => {
  const grn = (status: GoodsReceiptStatus, all: boolean, more = {}) =>
    ({ status, canEdit: all && status === 'Draft', canPost: all && status === 'Draft', canDelete: all && status === 'Draft', orderClosed: false, isBilled: false, lines: [{ acceptedQuantity: 5 }], ...more })
  const names = { post: 'Stores', bill: 'Accounts', delete: 'the Owner' }
  it('post, then bill, then done', () => {
    const on = { bill: true, billsOff: false }
    const none = { bill: false, billsOff: false }
    expect(goodsReceiptNext(grn('Draft', true), on, names).main).toBe('post')
    expect(goodsReceiptNext(grn('Draft', true, { canPost: false }), on, names).main).toBe('edit')
    expect(goodsReceiptNext(grn('Draft', false), none, names).state).toMatchObject({ kind: 'waiting', who: 'Stores' })
    expect(goodsReceiptNext(grn('Draft', true, { orderClosed: true, canEdit: false, canPost: false }), on, names).main).toBe('delete')
    expect(goodsReceiptNext(grn('Draft', false, { orderClosed: true }), none, names).state).toMatchObject({ kind: 'waiting', who: 'the Owner' })
    expect(goodsReceiptNext(grn('Posted', true), on, names).main).toBe('bill')
    expect(goodsReceiptNext(grn('Posted', false), none, names).state).toMatchObject({ kind: 'waiting', who: 'Accounts' })
    for (const g of [grn('Posted', true, { isBilled: true }), grn('Posted', true, { lines: [{ acceptedQuantity: 0 }] })]) expect(goodsReceiptNext(g, on, names).state.kind).toBe('done')
    expect(goodsReceiptNext(grn('Posted', true), { bill: false, billsOff: true }, names).state.kind).toBe('done')
  })
})

it('Order this starts with the material, its reorder quantity, GST and last rate', () => {
  const m = { id: 4, code: 'MDF', name: 'MDF', unit: 'Nos', hsnCode: null, taxRateId: 2, lastPurchaseRate: 110, isActive: true }
  expect(lineOf(m, 20)).toEqual({ materialId: '4', quantity: '20', rate: '110', taxRateId: '2' })
  expect(lineOf({ ...m, taxRateId: null, lastPurchaseRate: null }, null)).toEqual({ materialId: '4', quantity: '', rate: '', taxRateId: '' })
})
