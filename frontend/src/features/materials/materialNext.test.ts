import { expect, it } from 'vitest'
import { materialNext } from './materialNext'
import type { Material } from './materialsApi'

const low = { isActive: true, isLow: true, minimumStock: 10, openOrderStatus: null, openOrderId: null, openOrderNumber: null, canEdit: true }
const all = { create: true, edit: true, approve: true }
const none = { create: false, edit: false, approve: false }
const who = { create: 'Buyer', edit: 'Buyer', approve: 'the Owner' }

it('a low material is ordered once: its open order is finished, approved, sent, then waited for (task G.6)', () => {
  const EXPECTED: Record<NonNullable<Material['openOrderStatus']>, [string | null, string]> = {
    Draft: ['openOrder', 'Buyer'], PendingApproval: ['openOrder', 'the Owner'], Approved: ['openOrder', 'Buyer'], Sent: [null, 'the goods'], PartReceived: [null, 'the goods'],
  }
  expect(materialNext(low, all, who)).toMatchObject({ state: { kind: 'next' }, main: 'order' })
  expect(materialNext(low, none, who)).toMatchObject({ state: { kind: 'waiting', who: 'Buyer' }, main: null })
  for (const [status, [main, name]] of Object.entries(EXPECTED)) {
    const m = { ...low, openOrderStatus: status as Material['openOrderStatus'], openOrderId: 3, openOrderNumber: 'PO/0003' }
    const mine = materialNext(m, all, who)
    expect([mine.main, mine.state.kind, mine.state.text.includes('PO/0003')]).toEqual([main, main ? 'next' : 'waiting', true])
    expect(materialNext(m, none, who)).toMatchObject({ state: { kind: 'waiting', who: name }, main: null })
    // An order this person may not open has no button.
    expect(materialNext({ ...m, openOrderId: null, openOrderNumber: null }, all, who)).toMatchObject({ state: { kind: 'waiting', who: name }, main: null })
  }
})

it('enough stock, no minimum or switched off is all done', () => {
  for (const m of [{ ...low, isLow: false }, { ...low, isActive: false }, { ...low, isLow: false, minimumStock: null }, { ...low, isLow: false, minimumStock: null, canEdit: false }]) {
    const { state, main } = materialNext(m, all, who)
    expect([state.kind, state.text !== '', main]).toEqual(['done', true, null])
  }
})
