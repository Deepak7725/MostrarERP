import { describe, expect, it } from 'vitest'
import { stickOuts } from './stickOut'
import type { SceneShop, SceneUnit, SceneWall } from './scene/look'

// Task E.12: what the editor refuses. A 3 m × 3 m room, 2.4 m high; a shelf unit on wall 1 and a counter in the middle.
const unit = (more: Partial<SceneUnit>): SceneUnit => ({
  unitTypeId: 1, name: 'Shelf', code: 'S1', widthMm: 900, heightMm: 2100, depthMm: 450, baseHeightMm: 100, glassHeightMm: 0, shelfHeights: [],
  boardCount: 0, boardLengthMm: null, boardWidthMm: null, pillarAfterMm: 0, fromLeftMm: 0, xMm: 0, yMm: 0, rotationDegrees: 0, backdropId: null,
  cabinetColourId: null, shelfColourId: null, pillarColourId: null, glassColourId: null, boardColourId: null, placements: [], ...more,
})
const wall = (name: string, units: SceneUnit[] = []): SceneWall => ({ name, lengthMm: 3000, heightMm: 2400, cornerDegrees: 90, colourId: null, openings: [], units })
const shop = (wallUnit: Partial<SceneUnit>, counter: Partial<SceneUnit>): SceneShop => ({
  walls: [wall('Back', [unit(wallUnit)]), wall('Right'), wall('Front'), wall('Left')],
  freeUnits: [unit({ unitTypeId: 2, name: 'Counter', code: 'C1', widthMm: 1200, depthMm: 600, heightMm: 1000, baseHeightMm: 900, glassHeightMm: 100, xMm: 1500, yMm: 1500, ...counter })],
  themeId: null, floorColourId: null, ceilingColourId: null, wallColourId: null, wallThicknessMm: 230,
})
const types = [{ id: 1, glass: 'Front' as const }, { id: 2, glass: 'Box' as const }]
const base = { onBase: 0, shape: 'Rectangle' as const, depthMm: 300, tiers: 1, stepMm: 40, colourId: null, printBackdropId: null, printOn: 'None' as const }

describe('stickOuts', () => {
  it('finds nothing in a design that fits', () => {
    expect(stickOuts(shop({}, {}), types, [])).toEqual([])
  })

  it('finds a unit past its wall, taller than the wall, a counter through a wall and a base past the deck', () => {
    expect(stickOuts(shop({ fromLeftMm: 2500, heightMm: 2500 }, { xMm: 200, bases: [{ ...base, widthMm: 1300, heightMm: 50 }] }), types, [])).toEqual([
      'Back · S1: Runs 400 mm past the end of the wall.',
      'Back · S1: Reaches 2500 mm; the wall is 2400 mm high.',
      'C1: Goes through Left.',
      'C1: The bases need 1300 mm across; the deck has 1188 mm.',
    ])
  })

  it('finds props that do not fit their level', () => {
    const placements = [{ id: null, positions: null, shelf: 0, board: 0, propId: 7, quantity: 50, bodyColourId: null, metalColourId: null }]
    expect(stickOuts(shop({}, { placements }), types, [{ id: 7, lengthMm: 200, widthMm: 200, heightMm: 80 }])).toEqual(['C1: Does not fit: 50 on Deck, room for 10.'])
  })
})
