import { describe, expect, it } from 'vitest'
import type { SiteDesignValues } from '../siteDesignSchema'
import { copyProps, unitAt } from './copyProps'

// Task F.17: W5's props onto other units; a unit whose copy would stick out stays as it was.
const unit = (code: string, more: object = {}) => ({ id: 1, code, placements: [], trays: [{ id: 3, shelf: 0 }], bases: [], ...more })
const prop = { id: 9, propId: 7, shelf: 1, board: 0, quantity: 4, positions: null, bodyColourId: 2, metalColourId: null }
const values = {
  walls: [{ units: [unit('W5', { placements: [prop], trays: [{ id: 4, shelf: 1 }] }), unit('W8'), unit('W9', { placements: [{ ...prop, propId: 1 }] }), unit('W12')] }],
  freeUnits: [unit('C1')],
} as unknown as SiteDesignValues
// Pretend W12 is too small: props on it stick out.
const problems = (v: SiteDesignValues) => (unitAt(v, 'walls.0.units.3')!.placements.length ? ['W12: Does not fit.'] : [])

describe('copyProps', () => {
  it('replaces the props on the ticked units, skips one with no room, and leaves the rest alone', () => {
    const r = copyProps(values, 'walls.0.units.0', ['walls.0.units.1', 'walls.0.units.2', 'walls.0.units.3', 'walls.0.units.0'], false, problems)
    expect(r.took).toEqual(['walls.0.units.1', 'walls.0.units.2'])
    expect(r.noRoom).toEqual(['walls.0.units.3'])
    expect(unitAt(r.values, 'walls.0.units.2')!.placements).toEqual([{ ...prop, id: null }])
    expect(unitAt(r.values, 'walls.0.units.2')!.trays).toEqual([{ id: 3, shelf: 0 }])
    expect(unitAt(r.values, 'walls.0.units.3')!.placements).toEqual([])
    expect(unitAt(values, 'walls.0.units.1')!.placements).toEqual([]) // the form's values are not touched
  })

  it('copies trays and bases too when asked', () => {
    const r = copyProps(values, 'walls.0.units.0', ['freeUnits.0'], true, problems)
    expect(unitAt(r.values, 'freeUnits.0')!.trays).toEqual([{ id: null, shelf: 1 }])
  })
})
