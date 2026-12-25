import { expect, it } from 'vitest'
import { challanDone, challanNext } from './challanNext'
import type { ChallanStatus } from './dispatchApi'

const STATUSES = Object.keys({ Ready: 1, Dispatched: 1, Delivered: 1 } satisfies Record<ChallanStatus, 1>) as ChallanStatus[]
const who = { dispatch: 'the Owner', resume: 'Salesperson' }

it.each(STATUSES)('a challan that is %s always has a line, and a button whenever it says Next (task G.6)', (status) => {
  for (const can of [true, false]) for (const order of [undefined, 'Ready', 'OnHold', 'Cancelled']) for (const mayResume of [true, false]) for (const unpackedJob of [null, 'JC/0001']) {
    const c = { status, canEdit: can, canDispatch: can && unpackedJob === null, unpackedJob }
    const done = challanDone(c, order)
    if (done !== null) { expect(done.text).toMatch(/\.$/); continue }
    const { state, main } = challanNext(c, order, mayResume, who)
    expect(state.text).not.toBe('')
    expect(main !== null).toBe(state.kind === 'next')
  }
})

it('sends the goods, waits, or stops with its order (task G.6)', () => {
  const ready = { status: 'Ready' as const, canEdit: true, canDispatch: true, unpackedJob: null }
  const viewer = { ...ready, canEdit: false, canDispatch: false }
  expect(challanNext(ready, 'Ready', true, who).main).toBe('dispatch')
  expect(challanNext(viewer, 'Ready', true, who).state).toEqual({ kind: 'waiting', who: 'the Owner', text: 'send the goods' })
  expect(challanNext(ready, 'OnHold', true, who).main).toBe('openOrder')
  expect(challanNext(ready, 'OnHold', false, who).state).toMatchObject({ kind: 'waiting', who: 'Salesperson' })
  const movedBack = { ...ready, canDispatch: false, unpackedJob: 'JC/0001' }
  expect(challanDone(movedBack, 'InProduction')).toBeNull()
  expect(challanNext(movedBack, 'InProduction', true, who)).toMatchObject({ main: 'edit', state: { kind: 'next', text: expect.stringContaining('JC/0001') } })
  expect(challanNext({ ...movedBack, canEdit: false }, undefined, true, who).state).toMatchObject({ kind: 'waiting', who: 'the Owner' })
  const notSent = { kind: 'stopped', text: 'These goods are not sent.' }
  expect([challanDone(ready, 'Ready'), challanDone(viewer, 'Cancelled'), challanDone({ ...ready, canDispatch: false }, undefined)]).toEqual([null, notSent, notSent])
})
