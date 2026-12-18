import { describe, expect, it } from 'vitest'
import { fillBlanks, formPath, newUnit, toNumber, wallLetter } from './siteDesignSchema'
import type { UnitTypeOption } from './siteDesignsApi'

describe('shop design editor helpers', () => {
  it('maps the server field keys to form paths', () => {
    expect(formPath('walls[3].openings[0]')).toBe('walls.3.openings.0')
    expect(formPath('Walls[0].LengthMm')).toBe('walls.0.lengthMm')
    expect(formPath('floorName')).toBe('floorName')
  })

  it('names walls A, B, C… and reads an empty mm box as blank', () => {
    expect([wallLetter(0), wallLetter(2), wallLetter(26)]).toEqual(['A', 'C', 'W27'])
    expect([toNumber(''), toNumber('18760'), toNumber(undefined)]).toEqual([null, 18760, null])
  })

  it('fills boxes left empty from the unit type, but never the width (task F.5)', () => {
    const type = { id: 1, name: 'Wall showcase', widthMm: 900, heightMm: 2100, depthMm: 450, baseHeightMm: 750, glassHeightMm: 1000, shelfHeights: [400], glass: 'Front', shape: 'Flat', fromFloorMm: null } as unknown as UnitTypeOption
    const unit = { ...newUnit(type, 'W1'), name: 'Vessels', widthMm: null, heightMm: null, depthMm: 600, railGapMm: null } as unknown as Parameters<typeof fillBlanks>[0]
    const filled = fillBlanks(unit, type)
    expect([filled.name, filled.widthMm, filled.heightMm, filled.depthMm, filled.railGapMm, filled.boardLengthMm]).toEqual(['Vessels', null, 2100, 600, 0, null])
  })
})
