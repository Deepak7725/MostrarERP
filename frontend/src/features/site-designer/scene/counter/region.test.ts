import { ShapeUtils, Vector2 } from 'three'
import { describe, expect, it } from 'vitest'
import type { SceneUnitShape } from '../geometry'
import type { SceneUnit } from '../look'
import { dressing } from './lines'
import { curveOf, nicheBody } from '../geometry'
import { baseUnder, levelAtHeight, levelCount, levelOutline, levelRegion, levelStage, panelShapes, shelfOfThing, widened } from './region'

const wall: SceneUnitShape = { widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, glassHeightMm: 0, shelfHeights: [400, 800], boardCount: 0, boardLengthMm: 0, boardWidthMm: 0 }
const look = { backColourId: null, backdropId: null, lit: null, depthMm: null }

describe('a niche', () => {
  const niche: SceneUnitShape = { ...wall, widthMm: 600, heightMm: 600, depthMm: 450, baseHeightMm: 0, glassHeightMm: 600, shelfHeights: [], topShape: 'RoundArch', fromFloorMm: 900, nicheMerges: [] }
  it('without the mark of a counter (nicheMerges) stays an ordinary wall unit, as before', () => {
    for (const topShape of ['Flat', 'RoundArch', 'Circle', 'Hexagon'] as const) {
      const old = { ...niche, topShape, nicheMerges: null }
      expect([nicheBody(old, 'Front'), curveOf(old, 'Front')]).toEqual([null, null])
    }
  })
  it('has a frame round its shape and a floor to stand on', () => {
    for (const topShape of ['Flat', 'RoundArch', 'ShallowArch', 'RoundedRectangle', 'Pill', 'Circle'] as const) {
      const body = nicheBody({ ...niche, topShape }, 'Front')!
      const [xs, ys] = [body.outer.map((p) => p.x), body.outer.map((p) => p.y)]
      expect([Math.min(...xs), Math.max(...xs), Math.max(...ys)].map(Math.round)).toEqual([-300, 300, 600])
      expect(Math.round(Math.min(...ys))).toBe(['Flat', 'RoundArch', 'ShallowArch'].includes(topShape) ? -18 : 0)
      const r = levelRegion({ ...niche, topShape }, 'Front', 0)!
      expect(r.y0).toBeGreaterThanOrEqual(902)
      expect(r.x1).toBeGreaterThan(150)
    }
    for (const topShape of ['RoundArch', 'ShallowArch'] as const) { // standing on the floor: nothing of it is in the floor
      const body = nicheBody({ ...niche, topShape, fromFloorMm: null }, 'Front')!
      expect(Math.min(...body.outer.map((p) => p.y))).toBeCloseTo(0, 0)
      const [ring, hole] = [body.outer, body.inner.toReversed()].map((o) => o.map((p) => new Vector2(p.x, p.y)))
      const all = [...ring!, ...hole!]
      const drawn = ShapeUtils.triangulateShape(ring!, [hole!]).reduce((s, [a, b, c]) => s + Math.abs(ShapeUtils.area([all[a!]!, all[b!]!, all[c!]!])), 0)
      expect(drawn).toBeCloseTo(Math.abs(ShapeUtils.area(ring!)) - Math.abs(ShapeUtils.area(hole!)), 0) // the frame is whole though its opening touches the floor
    }
    expect(nicheBody({ ...niche, baseHeightMm: 400 }, 'Front')).toBeNull()
    expect(nicheBody({ ...niche, topShape: 'Flat', fromFloorMm: null }, 'Front')).toBeNull() // an old showcase without a base stays as it is
  })
  it('has the gold line of the chosen level along its opening, at the height it hangs; a straight one keeps its box', () => {
    for (const topShape of ['RoundArch', 'ShallowArch', 'RoundedRectangle', 'Pill', 'Circle', 'Hexagon'] as const) {
      const shaped = { ...niche, topShape }
      expect(levelOutline(shaped, 'Front', 0)).toEqual(curveOf(shaped, 'Front')!.map((p) => ({ x: p.x, y: p.y + 900 })))
    }
    for (const [unit, shelf] of [[{ ...niche, topShape: 'Flat' }, 0], [wall, 1]] as const) {
      const r = levelRegion(unit, 'Front', shelf)!
      expect(levelOutline(unit, 'Front', shelf)).toEqual([{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }])
    }
    expect(levelOutline(wall, 'Front', 9)).toEqual([])
  })
  it('opens whole, and its standing panels stay inside the curve', () => {
    expect(levelStage(niche, 'Front', 0)).toMatchObject({ y0: 900, y1: 1500 })
    const r = levelRegion(niche, 'Front', 0)!
    const [plain, inside] = [panelShapes(r, 'ThreeArches'), panelShapes(r, 'ThreeArches', { unit: niche, glass: 'Front' })]
    expect(inside[0]!.heightMm).toBeLessThanOrEqual(plain[0]!.heightMm)
    expect(panelShapes(r, 'Fluted', { unit: niche, glass: 'Front' })[0]!.top!(280)).toBeLessThan(300)
  })
})

it('the stage grows for what is too tall or too wide for it, and stays as it is for what fits', () => {
  const stage = { x0: -500, x1: 500, y0: 100, y1: 600, z0: -200, z1: 200 }
  expect(widened(stage, [])).toEqual(stage)
  expect(widened(stage, [{ x0: -100, x1: 100, y0: 100, y1: 500 }])).toEqual(stage)
  expect(widened(stage, [{ x0: -100, x1: 700, y0: 100, y1: 900 }])).toEqual({ ...stage, x1: 740, y1: 940 })
})

describe('baseUnder', () => {
  it('is the base a prop or tray stands on, and nothing for the shelf or a base', () => {
    const unit = { ...wall, placements: [{ onBase: 2 }, { onBase: 0 }], trays: [{ onBase: 1 }], bases: [{}, {}] } as unknown as SceneUnit
    const on = (hit: object) => baseUnder(unit, { unit: 'freeUnits.0', rotationY: 0, ...hit })
    expect([on({ placement: 0 }), on({ placement: 1 }), on({ tray: 0 }), on({ base: 1 }), on({ placement: 9 })]).toEqual([1, null, 0, null, null])
  })
})

describe('levelRegion', () => {
  it('goes from the surface to the shelf above, and at the top to the lid', () => {
    expect(levelCount(wall, 'Front')).toBe(3)
    const [deck, low, top] = [0, 1, 2].map((k) => levelRegion(wall, 'Front', k)!)
    expect(deck!.y0).toBe(752) // on the deck board
    expect(deck!.y1).toBeLessThan(1150)
    expect(low!.y0).toBeGreaterThanOrEqual(1150)
    expect(low!.y1).toBeLessThan(1550)
    expect(top!.y1).toBeLessThan(2225)
    expect(levelRegion(wall, 'Front', 3)).toBeNull()
  })

  it('counts the space behind a standing panel, and a shallower shelf', () => {
    const own: SceneUnitShape = { ...wall, shelfLooks: [{ ...look, shelf: 1, backPanel: 'Arch', depthMm: 400 }] }
    const [plain, r] = [levelRegion(wall, 'Front', 1)!, levelRegion(own, 'Front', 1)!]
    expect([r.z0, r.z1]).toEqual([plain.z0, plain.z0 + 400])
  })

  it('works on a front counter and has an end without a lid', () => {
    const r = levelRegion({ ...wall, heightMm: 1000, baseHeightMm: 600, glassHeightMm: 394, shelfHeights: [] }, 'Box', 0)!
    expect(r.y0).toBe(602)
    expect(r.y1).toBeLessThanOrEqual(1000)
    expect(Number.isFinite(levelRegion({ ...wall, shelfHeights: [] }, 'None', 0)?.y1 ?? 0)).toBe(true)
  })

  it('shows the slab under the level and the full cabinet round it', () => {
    const s = levelStage(wall, 'Front', 1)!
    expect(s.y0).toBeLessThan(levelRegion(wall, 'Front', 1)!.y0)
    expect([s.x0, s.x1, s.z0, s.z1]).toEqual([-745, 745, -300, 300])
  })
})

it('knows the level under a tap; the base and the canopy are none', () => {
  expect([100, 760, 1146, 1300, 1700, 2220].map((y) => levelAtHeight(wall, 'Front', y))).toEqual([null, 0, 1, 1, 2, null])
})

it('finds the level of a thing through the base it stands on', () => {
  const base = { shelf: 2, onBase: 0, shape: 'Round', widthMm: 200, depthMm: 200, heightMm: 40, tiers: 1, stepMm: 40, colourId: null }
  const unit = { ...wall, bases: [base], trays: [], placements: [{ propId: 1, shelf: 0, onBase: 1, quantity: 1 }, { propId: 1, shelf: 1, onBase: 0, quantity: 1 }] } as unknown as SceneUnit
  const hit = (placement: number) => ({ unit: 'freeUnits.0' as const, placement, piece: 0, rotationY: 0 })
  expect([shelfOfThing(unit, hit(0)), shelfOfThing(unit, hit(1)), shelfOfThing(unit, hit(5))]).toEqual([2, 1, null])
  expect(shelfOfThing(unit, { unit: 'freeUnits.0', base: 0, rotationY: 0 })).toBe(2)
})

it('sizes the standing panels to the level', () => {
  const r = { x0: -500, x1: 500, y0: 0, y1: 400, z0: 0, z1: 500 }
  expect(panelShapes(r, 'None')).toEqual([])
  expect(panelShapes(r, 'Arch')).toEqual([{ x: 0, widthMm: 432, heightMm: 360, arch: true }])
  expect(panelShapes(r, 'Fluted')).toEqual([{ x: 0, widthMm: 1000, heightMm: 360, arch: false }])
  const three = panelShapes(r, 'ThreeArches')
  expect(three.map((s) => Math.round(s.x))).toEqual([-333, 0, 333])
  expect(three[0]!.heightMm).toBeLessThan(three[1]!.heightMm)
})

describe('the lines drawn on the cabinet', () => {
  it('puts quiet doors on a plain base; drawers win', () => {
    expect(dressing(wall, 'Front').seams).toHaveLength(3) // the top line and two between three doors
    expect(dressing({ ...wall, drawerCount: 3 }, 'Front').seams).toEqual([])
  })
  it('frames the front of a glass counter in panels; drawers win there too', () => {
    const counter = { ...wall, widthMm: 2000, heightMm: 1050, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: [] }
    const top = dressing({ ...counter, drawerCount: 4 }, 'Box').gold.length // only the line under the glass
    expect(dressing(counter, 'Box').gold).toHaveLength(top + 3 * 4)
    expect(dressing({ ...counter, widthMm: 700 }, 'Box').gold).toHaveLength(top + 4)
  })
  it('leaves nothing across an open level', () => {
    const top = levelRegion(wall, 'Front', 2)!.y1
    for (const [, y, , w, h] of dressing(wall, 'Front').gold) if (w > 1000 && y > 1700) expect(y - h / 2).toBeGreaterThanOrEqual(top)
  })
  it('ignores the arm depths every form carries for L counters', () => {
    expect(dressing({ ...wall, arm1DepthMm: 600, arm2DepthMm: 600 }, 'Front').gold.length).toBeGreaterThan(4)
    expect(dressing({ ...wall, topShape: 'LShape' }, 'Box').gold).toEqual([])
  })
  it('keeps every line on the cabinet', () => {
    for (const w of [600, 1490, 3000]) for (const [x, , , bar] of Object.values(dressing({ ...wall, widthMm: w }, 'Front')).flat()) expect(Math.abs(x) + bar / 2).toBeLessThanOrEqual(w / 2 + 3)
  })
})
