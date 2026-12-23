import { describe, expect, it } from 'vitest'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { newUnit, type SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { unitAt } from './copyProps'
import { fillEmptyLevels, propFor } from './fillLevels'
import { levelsOf, oneRow } from './props'
import { unitFromValues, type Library } from '../scene/look'

// Task F.19: an empty wall showcase (deck + 2 shelves) and a counter (150 mm glass) get props in one go.
const showcase = { id: 1, name: 'Wall showcase', widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, glassHeightMm: 1200, shelfHeights: [400, 800], glass: 'Front', shape: 'Flat', fromFloorMm: null } as unknown as UnitTypeOption
const counter = { id: 2, name: 'Counter', widthMm: 2000, heightMm: 1050, depthMm: 500, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: [], glass: 'Box', shape: 'Flat', fromFloorMm: null } as unknown as UnitTypeOption
const types = [{ id: 1, name: 'Necklace' }, { id: 2, name: 'Earring' }, { id: 3, name: 'Ring' }]
const prop = (id: number, propTypeId: number, l: number, w: number, h: number, isActive = true) =>
  ({ id, propTypeId, lengthMm: l, widthMm: w, heightMm: h, isActive, defaultPerUnit: null }) as DesignProp
const props = [prop(1, 1, 200, 150, 300), prop(2, 1, 220, 160, 360), prop(3, 1, 200, 150, 380, false), prop(4, 2, 80, 80, 120), prop(5, 3, 50, 50, 60)]
const library = { props, colours: [], themes: [], backdrops: [] } as unknown as Library
const values = { walls: [{ units: [newUnit(showcase, 'W1')] }], freeUnits: [newUnit(counter, 'C1', { xMm: 0 })] } as unknown as SiteDesignValues
const all = ['walls.0.units.0', 'freeUnits.0'] as const

describe('fillEmptyLevels', () => {
  it('puts one row of necks on the showcase levels and earring stands on the counter deck', () => {
    const r = fillEmptyLevels(values, [...all], [showcase, counter], library, types, () => [])
    const w1 = unitAt(r.values, 'walls.0.units.0')!.placements
    expect(w1.map((p) => [p.shelf, p.propId])).toEqual([[0, 2], [1, 2], [2, 2]]) // the tallest active neck that fits (not the inactive 380)
    const level = levelsOf(unitFromValues(unitAt(values, 'walls.0.units.0')!), 'Front')[0]!
    expect(w1[0]!.quantity).toBe(oneRow(level, props[1]!))
    expect(unitAt(r.values, 'freeUnits.0')!.placements.map((p) => p.propId)).toEqual([4])
    expect([r.filled, r.units.length, r.leftEmpty]).toEqual([4, 2, []])
    expect(unitAt(values, 'freeUnits.0')!.placements).toEqual([]) // the form's values are not touched
  })

  it('keeps filled levels, leaves a level empty when it would stick out, and follows the unit type\'s prop type', () => {
    const start = structuredClone(values)
    unitAt(start, 'walls.0.units.0')!.placements = [{ id: 5, propId: 1, shelf: 1, board: 0, onBase: 0, quantity: 2, positions: null, bodyColourId: null, metalColourId: null }]
    const stick = (v: SiteDesignValues) => (unitAt(v, 'walls.0.units.0')!.placements.some((p) => p.shelf === 2) ? ['W1: sticks out'] : [])
    const r = fillEmptyLevels(start, [...all], [showcase, { ...counter, fillPropTypeId: 3 }], library, types, stick)
    expect(unitAt(r.values, 'walls.0.units.0')!.placements.map((p) => [p.shelf, p.propId])).toEqual([[1, 1], [0, 2]])
    expect(unitAt(r.values, 'freeUnits.0')!.placements.map((p) => p.propId)).toEqual([5])
    expect(r.leftEmpty).toEqual(['W1 · Shelf 2'])
  })

  it('new rows start in a colour that shows against the back, rows already there keep theirs (task F.40)', () => {
    const colour = (id: number, hex: string) => ({ id, hex, material: 'Velvet', usedFor: ['Prop'], isActive: true })
    const navy = { ...library, colours: [colour(1, '#1F2A44'), colour(2, '#D8C3A5')], themes: [{ id: 7, picks: { PropBody: 1, BackPanel: 1 }, backdropId: null }] } as unknown as Library
    const start = { ...structuredClone(values), themeId: '7' }
    unitAt(start, 'walls.0.units.0')!.placements = [{ id: 5, propId: 1, shelf: 1, board: 0, onBase: 0, quantity: 2, positions: null, bodyColourId: null, metalColourId: null }]
    const r = fillEmptyLevels(start, [...all], [showcase, counter], navy, types, () => [])
    expect(unitAt(r.values, 'walls.0.units.0')!.placements.map((p) => p.bodyColourId)).toEqual([null, 2, 2])
  })

  it('picks nothing when no prop fits the level', () => {
    const low = levelsOf(unitFromValues(unitAt(values, 'freeUnits.0')!), 'Box')[0]!
    expect(propFor({ ...low, clear: 40 }, props, types, null)).toBeNull()
  })
})
