import { describe, expect, it } from 'vitest'
import { arrange, levelsOf } from '../props/props'
import type { SceneUnitShape } from '../scene/geometry'
import { overlapWarnings } from '../scene/overlaps'

describe('a round niche', () => {
  const niche: SceneUnitShape = { shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null, widthMm: 600, heightMm: 600, depthMm: 450, baseHeightMm: 0, glassHeightMm: 600, topShape: 'Circle', fromFloorMm: 900 }
  const two = [{ id: null, propId: 7, shelf: 0, board: 0, quantity: 2, positions: null, bodyColourId: null, metalColourId: null }]
  const tall = [{ id: 7, lengthMm: 200, widthMm: 150, heightMm: 380 }]

  it('of a shop made before the counters is filled and checked as it was then (numbers of that release)', () => {
    const [deck, ...more] = levelsOf(niche, 'Front')
    expect(more).toEqual([])
    expect(deck).toMatchObject({ x0: -282, x1: 282, z0: -207, z1: 219, y: 902, clear: 598 })
    expect(arrange(deck!, tall[0]!, 2)).toEqual([{ x: -141, z: 6 }, { x: 141, z: 6 }])
    expect(overlapWarnings({ ...niche, placements: two }, 'Front', tall)).toEqual([])
  })

  it('made as a counter follows its curve', () => {
    const made = { ...niche, nicheMerges: [] }
    expect(levelsOf(made, 'Front')[0]!.x1).toBeCloseTo(169.2)
    const high = [{ ...tall[0]!, heightMm: 500 }]
    const byHand = [{ ...two[0]!, quantity: 1, positions: [{ x: 65, z: 6 }] }]
    expect(overlapWarnings({ ...made, placements: byHand }, 'Front', high)).toEqual([expect.stringContaining('touches the curve')])
    expect(overlapWarnings({ ...niche, placements: byHand }, 'Front', high)).toEqual([])
  })
})
