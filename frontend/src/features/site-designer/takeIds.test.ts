import { expect, it } from 'vitest'
import { takeIds } from './designDraft'

it('what changed while saving takes the new numbers, each once; only rows added since stay without one (task K.2)', () => {
  const row = (propId: number, id: number | null = null, quantity = 1) => ({ id, propId, quantity })
  const sent = { freeUnits: [{ id: null, name: 'A', placements: [row(1), row(1), row(2)] }] }
  const saved = { freeUnits: [{ id: 5, name: 'A', placements: [row(1, 11), row(1, 12), row(2, 13)] }] }
  const after = (placements: object[]) => takeIds({ freeUnits: [{ id: null, name: 'A', placements }] }, sent, saved).freeUnits[0]!
  expect(after([row(1), row(2), row(3)])).toMatchObject({ id: 5, placements: [{ id: 11 }, { id: 13 }, { id: null }] }) // one gone, one new: same number of rows, no wrong number
  expect(after([row(1), row(1, null, 4), row(2)]).placements).toMatchObject([{ id: 11 }, { id: 12, quantity: 4 }, { id: 13 }])
  expect(after([row(2), row(1), row(1), row(3)]).placements).toMatchObject([{ id: 13 }, { id: 11 }, { id: 12 }, { id: null }])
})
