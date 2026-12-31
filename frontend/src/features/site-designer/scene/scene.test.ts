import { describe, expect, it } from 'vitest'
import { ExtrudeGeometry, Path, PerspectiveCamera, Shape, Vector2, Vector3 } from 'three'
import { archOf, archPaths, cornerReach, hasArea, hexHalfWidthAt, hexInner, hexPoints, holeOf, holesOf, nicheCells, outlineSlabs, panelGrid, placeFreeUnit, placeWallUnit, railHeights, roomView, savedShape, slopeOf, unitLight, unitParts, unitSpot, unitSpots, wallPieces } from './geometry'
import { arrange, levelsOf } from '../props/props'
import { dimensionChain } from './elevation'
import { fromDesign, fromValues, makeLook, unitFromType, type Library } from './look'
import { toValues } from '../siteDesignSchema'

const area = (rects: { start: number; end: number; bottom: number; top: number }[]) => rects.reduce((s, r) => s + (r.end - r.start) * (r.top - r.bottom), 0)

describe('wall pieces', () => {
  it('cuts a door and a window out of the wall and keeps the rest', () => {
    const holes = holesOf(6000, 3000, [
      { type: 'Door', fromLeftMm: 1000, widthMm: 900, fromFloorMm: 0, heightMm: 2100 },
      { type: 'Window', fromLeftMm: 3000, widthMm: 1200, fromFloorMm: 900, heightMm: 1200 },
      { type: 'Pillar', fromLeftMm: 5000, widthMm: 300, fromFloorMm: 0, heightMm: null }, // a column, not a hole
    ])
    expect(holes).toHaveLength(2)
    const pieces = wallPieces(6000, 3000, holes)
    expect(area(pieces)).toBe(6000 * 3000 - 900 * 2100 - 1200 * 1200)
    // Nothing solid inside the door.
    expect(pieces.some((p) => p.start < 1900 && p.end > 1000 && p.bottom < 2100)).toBe(false)
  })

  it('an entrance with no height goes right through', () => {
    const pieces = wallPieces(6200, 3000, holesOf(6200, 3000, [{ type: 'Entrance', fromLeftMm: 2100, widthMm: 2000, fromFloorMm: 0, heightMm: null }]))
    expect(pieces).toEqual([{ start: 0, end: 2100, bottom: 0, top: 3000 }, { start: 4100, end: 6200, bottom: 0, top: 3000 }])
  })

  it('a plain wall is one piece', () => {
    expect(wallPieces(18760, 3000, [])).toEqual([{ start: 0, end: 18760, bottom: 0, top: 3000 }])
  })

  it('corners reach out on a normal corner and pull back where the wall sticks in', () => {
    expect(cornerReach(230, 90)).toBeCloseTo(230)
    expect(cornerReach(230, 270)).toBeCloseTo(-230)
    expect(cornerReach(230, 180)).toBeCloseTo(0)
  })
})

describe('placing units', () => {
  it('a wall unit stands inside the room, facing it', () => {
    // First wall runs to the right along y = 0; the room is below it (y > 0).
    const p = placeWallUnit({ x: 0, y: 0 }, { x: 6000, y: 0 }, 0, 1490, 600)
    expect(p.x).toBeCloseTo(0.745)
    expect(p.z).toBeCloseTo(0.3)
    expect(p.rotationY).toBeCloseTo(0)
  })

  it('a free counter keeps its plan position and turns the same way as on the plan', () => {
    const p = placeFreeUnit(4200, 3000, 90)
    expect([p.x, p.z]).toEqual([4.2, 3])
    expect(p.rotationY).toBeCloseTo(-Math.PI / 2)
  })
})

describe('unit parts', () => {
  const showcase = { widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, glassHeightMm: 1200, shelfHeights: [400, 800], boardCount: 0, boardLengthMm: null, boardWidthMm: null }

  it('a wall showcase: base, back panel, sides, canopy, front glass and two shelves', () => {
    const parts = unitParts(showcase, 'Front')
    const count = (part: string) => parts.filter((p) => p.part === part).length
    expect([count('back'), count('glass'), count('shelf'), count('deck')]).toEqual([1, 1, 2, 1])
    const glass = parts.find((p) => p.part === 'glass')!
    expect(glass.size[1]).toBeCloseTo(1.2)
    expect(glass.position[1]).toBeCloseTo(0.75 + 0.6) // from the base up the glass height
    // Canopy above the glass: 2225 − 1950 = 275 mm.
    expect(parts.some((p) => p.part === 'cabinet' && Math.abs(p.size[1] - 0.275) < 1e-9)).toBe(true)
  })

  it('a counter gets a glass box with a lid and boards lying on the deck', () => {
    const counter = { widthMm: 1200, heightMm: 1050, depthMm: 600, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: [], boardCount: 2, boardLengthMm: 572, boardWidthMm: 559 }
    const parts = unitParts(counter, 'Box')
    expect(parts.filter((p) => p.part === 'glass')).toHaveLength(5)
    expect(parts.filter((p) => p.part === 'back')).toHaveLength(0)
    const boards = parts.filter((p) => p.part === 'board')
    expect(boards).toHaveLength(2)
    expect(boards[0]!.size[0]).toBeCloseTo(0.572)
  })

  it('no glass when the glass height is 0, whatever the type says', () => {
    expect(unitParts({ ...showcase, glassHeightMm: 0 }, 'Front').some((p) => p.part === 'glass')).toBe(false)
  })

  it('changing the width changes the boxes at once (the "done when" of D.4)', () => {
    const wider = unitParts({ ...showcase, widthMm: 1908 }, 'Front').find((p) => p.part === 'back')!
    expect(wider.size[0]).toBeCloseTo(1.908)
  })

  it('task D.14: lit shelves get a strip under each shelf and one under the top; drawers fill the base in one row', () => {
    const count = (parts: ReturnType<typeof unitParts>, part: string) => parts.filter((p) => p.part === part).length
    expect(count(unitParts(showcase, 'Front'), 'light')).toBe(0)
    const fitted = unitParts({ ...showcase, litShelves: true, drawerCount: 3 }, 'Front')
    expect(count(fitted, 'light')).toBe(3) // two shelves + the opening top
    const drawers = fitted.filter((p) => p.part === 'drawer')
    expect([drawers.length, count(fitted, 'handle')]).toEqual([3, 3])
    expect(drawers[0]!.size[0]).toBeCloseTo((1490 / 3 - 16) / 1000) // a third of the width, less the gaps
    expect(drawers[0]!.position[1]).toBeCloseTo(0.375) // centred on the 750 mm base
    // A counter with no shelves lights only under its lid; no drawers on a base under 150 mm.
    const counter = { ...showcase, heightMm: 1050, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: [], litShelves: true }
    expect(count(unitParts(counter, 'Box'), 'light')).toBe(1)
    expect(count(unitParts({ ...showcase, baseHeightMm: 100, drawerCount: 2 }, 'Front'), 'drawer')).toBe(0)
  })
})

describe('elevation', () => {
  it('the dimension chain adds up to the wall: units, pillars and the left-over', () => {
    const units = Array.from({ length: 12 }, (_, i) => ({
      name: 'Wall showcase', code: `W${i + 1}`, fromLeftMm: i * 1532, widthMm: 1490, heightMm: 2225, baseHeightMm: 750, glassHeightMm: 1200, shelfHeights: [], pillarAfterMm: i < 11 ? 42 : 0,
    }))
    const chain = dimensionChain(18760, units)
    expect(chain.filter((s) => s.kind === 'unit')).toHaveLength(12)
    expect(chain.filter((s) => s.kind === 'pillar')).toHaveLength(11)
    expect(chain.at(-1)).toEqual({ kind: 'gap', from: 18342, to: 18760 }) // 418 mm left over
    expect(chain.reduce((s, x) => s + x.to - x.from, 0)).toBe(18760)
  })
})

describe('look', () => {
  const colours: Library['colours'] = [
    { id: 1, name: 'Navy velvet', code: null, material: 'Velvet', hex: '#1F2A44', usedFor: ['Cabinet'], catalogueOptionId: null, isActive: true, inUse: false, version: 1 },
    { id: 2, name: 'Walnut', code: null, material: 'Wood', hex: '#5C3A21', usedFor: ['Cabinet', 'Floor'], catalogueOptionId: null, isActive: true, inUse: false, version: 1 },
  ]
  const library: Library = { colours, themes: [{ id: 7, name: 'Gold', picks: { Cabinet: 1 }, backdropId: null, isActive: true, version: 1 }], backdrops: [], props: [] }

  it('a unit pick beats the theme, the theme beats the neutral stand-in', () => {
    const look = makeLook(library, 7)
    expect(look.paint('cabinet', 2).hex).toBe('#5C3A21')
    expect(look.paint('cabinet', null).hex).toBe('#1F2A44')
    expect(look.paint('floor', null).material).toBe('Marble') // nothing picked: stand-in
  })

  it('the same colour is the same paint every time, so a model on screen is not painted anew (task F.49)', () => {
    expect(makeLook({ ...library }, 7).paint('cabinet', null)).toBe(makeLook(library, 7).paint('cabinet', null))
  })

  it('a new design starts with the first theme and a 230 mm wall', () => {
    const v = toValues(null, null, 7)
    expect([v.themeId, v.wallThicknessMm]).toEqual(['7', 230])
    expect(fromValues(v).themeId).toBe(7)
  })
})

describe('shapes on the wall (task D.11, same cases as DesignLayoutTests)', () => {
  const box = { widthMm: 600, heightMm: 600, depthMm: 300, baseHeightMm: 0, glassHeightMm: 0, shelfHeights: [] as number[], boardCount: 0, boardLengthMm: null, boardWidthMm: null, fromFloorMm: 1200 }

  it('cuts the hole in the opening', () => {
    expect(holeOf({ ...box, topShape: 'Circle' }, 'None')[0]).toEqual({ x: 282, y: 291 })
    const corner = holeOf({ ...box, topShape: 'RoundedRectangle' }, 'None')[0]!
    expect([corner.x, Math.round(corner.y * 10) / 10]).toEqual([282, 497.4])
    expect(holeOf({ ...box, topShape: 'Pill' }, 'None')).toHaveLength(36)
    expect(holeOf({ ...box, topShape: 'Circle' }, 'Box')).toEqual([])
    expect(holeOf({ ...box, topShape: 'Hexagon' }, 'None')).toEqual([])
  })

  it('lifts a hanging unit and cuts a hexagon to its width', () => {
    expect(levelsOf(box, 'None')[0]!.y).toBe(1202)
    const deck = levelsOf({ ...box, topShape: 'Hexagon' }, 'None')[0]!
    expect([deck.x0, deck.x1, deck.y]).toEqual([-141, 141, 1218])
    expect(hexHalfWidthAt(box, 300)).toBe(282)
    expect(unitParts({ ...box, topShape: 'Hexagon' }, 'None')).toEqual([]) // its body is drawn from the outline
  })
})

describe('arched tops (task D.10)', () => {
  const open = { widthMm: 1200, heightMm: 2100, depthMm: 600, baseHeightMm: 900, glassHeightMm: 900, shelfHeights: [] as number[], boardCount: 0, boardLengthMm: null, boardWidthMm: null }

  it('matches the server: a half circle, a 1/6 rise, lowered above the top shelf', () => {
    expect(archOf({ ...open, topShape: 'RoundArch' }, 'Front')).toEqual({ span: 1164, spring: 1178, rise: 582, top: 1800, radius: 582 })
    expect(Math.round(archOf({ ...open, topShape: 'ShallowArch' }, 'Front')!.radius)).toBe(970)
    expect(archOf({ ...open, shelfHeights: [450], topShape: 'RoundArch' }, 'Front')!.rise).toBe(348)
  })

  it('flat units and counters have none', () => {
    expect(archOf(open, 'Front')).toBeNull()
    expect(archOf({ ...open, topShape: 'RoundArch' }, 'Box')).toBeNull()
  })

  it('draws the curve over the top in the elevation', () => {
    const arch = archOf({ ...open, topShape: 'RoundArch' }, 'Front')!
    expect(archPaths(arch, 0, (h) => 2100 - h).curve).toBe('M18,922 A582,582 0 0 1 1182,922')
  })
})

describe('unit preview from a unit type box (task D.12)', () => {
  const box = { widthMm: '900', heightMm: '2100', depthMm: '450', baseHeightMm: '900', glassHeightMm: '1000', shelfHeights: '400, 800', shape: 'RoundArch' as const, onWall: false, fromFloorMm: '', mirrorBack: false, litShelves: false, topSpotlight: false, drawerCount: 0, deckStyle: 'Flat' as const, deckSteps: 3, deckRiseMm: '60', arm1DepthMm: '600', arm2DepthMm: '600', cornerSide: 'Left' as const, railGapMm: '0', nichesAcross: 1, nichesDown: 1 }

  it('draws the typed sizes, shelves and shape, with no colours picked', () => {
    const u = unitFromType(box)
    expect([u.widthMm, u.heightMm, u.depthMm, u.baseHeightMm, u.glassHeightMm]).toEqual([900, 2100, 450, 900, 1000])
    expect(u.shelfHeights).toEqual([400, 800])
    expect(u.topShape).toBe('RoundArch')
    expect(u.fromFloorMm).toBeNull()
    expect([u.cabinetColourId, u.backdropId, u.boardCount]).toEqual([null, null, 0])
    // the same shape the design draws: an arch on a Front-glass unit
    expect(archOf(u, 'Front')).not.toBeNull()
  })

  it('hangs on the wall only when ticked, and keeps drawing while a box is blank or half typed', () => {
    expect(unitFromType({ ...box, onWall: true, fromFloorMm: '1200' }).fromFloorMm).toBe(1200)
    const typing = unitFromType({ ...box, widthMm: '', shelfHeights: '400, ab' })
    expect(typing.widthMm).toBe(0)
    expect(typing.shelfHeights).toEqual([])
  })
})

describe('round, oval and hexagon counters (task D.16)', () => {
  const oval = { widthMm: 1800, heightMm: 1000, depthMm: 900, baseHeightMm: 700, glassHeightMm: 300, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null, topShape: 'Oval' as const }

  it('draws a base, deck, glass ring and lid from the outline, and no boxes', () => {
    expect(outlineSlabs(oval, 'Box').map((s) => [s.part, s.bottom, s.height, s.outline.length, s.hole?.length ?? 0])).toEqual([
      ['cabinet', 0, 700, 72, 0], ['deck', 700, 2, 72, 0], ['glass', 700, 300, 72, 72], ['glass', 1000, 6, 72, 0],
    ])
    expect(unitParts(oval, 'Box')).toEqual([])
    expect(outlineSlabs({ ...oval, topShape: 'Hexagon' }, 'Box')[0]!.outline).toHaveLength(6)
    expect(outlineSlabs(oval, 'Front')).toEqual([])
  })

  it('keeps the deck flat and the outline only on free-standing counters', () => {
    expect(slopeOf({ ...oval, deckStyle: 'Tilted' }, 'Box', 400, -400)).toBeNull()
    expect([savedShape('Oval', 'Box', true), savedShape('Oval', 'Box', false), savedShape('Pill', 'AllRound', true), savedShape('Oval', 'Front', true), savedShape('Circle', 'Front', false)])
      .toEqual(['Oval', 'Flat', 'Flat', 'Flat', 'Circle'])
  })

  it('keeps props inside the outline, as the server does (DesignLayoutTests)', () => {
    const deck = levelsOf(oval, 'Box')[0]!
    expect([deck.x0, deck.x1, deck.z0, deck.z1].map((v) => Math.round(v * 10) / 10)).toEqual([-632.2, 632.2, -314, 314])
    const hexagon = levelsOf({ ...oval, topShape: 'Hexagon' }, 'Box')[0]!
    expect([hexagon.x0, hexagon.x1, hexagon.z0]).toEqual([-447, 447, -444])
  })
})

describe('L-shaped counters (task D.17)', () => {
  const ell = { widthMm: 2400, heightMm: 1200, depthMm: 1500, baseHeightMm: 900, glassHeightMm: 300, shelfHeights: [], boardCount: 1, boardLengthMm: 800, boardWidthMm: 300, topShape: 'LShape' as const, arm1DepthMm: 600, arm2DepthMm: 600 }

  it('draws the base, glass and lid as an L, with the boards across arm 1', () => {
    const slabs = outlineSlabs(ell, 'Box')
    expect(slabs.map((s) => [s.part, s.outline.length, s.hole?.length ?? 0])).toEqual([['cabinet', 6, 0], ['deck', 6, 0], ['glass', 6, 6], ['glass', 6, 0]])
    expect(slabs[2]!.hole![2]).toEqual({ x: -606, y: 156 }) // the glass's inner corner, 6 mm in
    expect(unitParts(ell, 'Box').map((p) => [p.part, Math.round(p.position[2] * 1000)])).toEqual([['board', 450]])
  })

  it('keeps the L for free-standing counters only, with a flat deck', () => {
    expect([savedShape('LShape', 'Box', true), savedShape('LShape', 'AllRound', false), savedShape('LShape', 'Front', true)]).toEqual(['LShape', 'Flat', 'Flat'])
    expect(slopeOf({ ...ell, deckStyle: 'Tilted' }, 'Box', 400, -400)).toBeNull()
  })
})

describe('wall panels (task D.18)', () => {
  it('splits a stretch into even flutes and panels like the PDF', () => {
    expect(panelGrid('Fluted', 2000, 3000, 50)).toEqual({ columns: 40, rows: 1 })
    expect(panelGrid('Panelled', 2000, 2700, 600)).toEqual({ columns: 3, rows: 2 })
    expect(panelGrid('None', 2000, 2700, 600)).toEqual({ columns: 0, rows: 0 })
  })
})

describe('unit lights (task D.20)', () => {
  const shape = { widthMm: 1000, heightMm: 2100, depthMm: 450, baseHeightMm: 900, glassHeightMm: 1100, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null }
  it('lights only units with lit shelves', () => {
    expect(unitLight(shape, 'Front')).toBeNull()
  })
  it('sits halfway up a wall unit, behind the glass, and under a counter lid', () => {
    expect(unitLight({ ...shape, litShelves: true }, 'Front')).toEqual({ position: [0, 1.5, expect.closeTo(0.139, 3)], distance: expect.closeTo(1.44, 3) })
    expect(unitLight({ ...shape, litShelves: true }, 'Box')!.position).toEqual([0, expect.closeTo(1.96, 3), 0])
  })
})

describe('top spotlight (task D.21)', () => {
  const shape = { widthMm: 1000, heightMm: 2100, depthMm: 450, baseHeightMm: 900, glassHeightMm: 1100, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null }
  it('is only on wall-type units that have it ticked', () => {
    expect(unitSpot(shape, 'Front')).toBeNull()
    expect(unitSpot({ ...shape, topSpotlight: true }, 'Box')).toBeNull()
  })
  it('hangs in the middle of the top of the opening and shines down to the deck', () => {
    const spot = unitSpot({ ...shape, topSpotlight: true }, 'Front')!
    expect(spot.lamp).toEqual([0, 2000, -3])
    expect(spot.floorY).toBe(900)
    expect(spot.coneRadius).toBeCloseTo(173.4, 1)
    expect(spot.pool).toEqual({ y: 1560, width: 771.2, height: 880, z: -206 })
  })
  it('follows the hole of a circle', () => {
    const spot = unitSpot({ ...shape, topSpotlight: true, topShape: 'Circle' }, 'Front')!
    expect(spot.lamp[1]).toBeCloseTo(1932, 0)
    expect(spot.floorY).toBeCloseTo(968, 0)
  })
  it('washes the whole back of a niche, whatever its shape; an old niche keeps its pool', () => {
    for (const topShape of ['Flat', 'Circle', 'Hexagon', 'RoundArch'] as const) {
      const niche = { ...shape, widthMm: 600, heightMm: 600, baseHeightMm: 0, glassHeightMm: 600, fromFloorMm: 900, topSpotlight: true, topShape }
      expect(unitSpot(niche, 'Front')!.wash).toBeUndefined()
      const { wash, lamp } = unitSpot({ ...niche, nicheMerges: [] }, 'Front')!
      expect(hasArea(wash!)).toBe(true)
      expect(lamp[1]).toBeCloseTo(Math.max(...wash!.map((p) => p.y)))
    }
  })
  it('gives every box of a niche counter the same wash with its own lamp; a wall unit keeps its one spotlight', () => {
    const boxes = { ...shape, widthMm: 1500, heightMm: 1200, baseHeightMm: 0, glassHeightMm: 1200, fromFloorMm: 900, topSpotlight: true, topShape: 'Flat' as const, nichesAcross: 3, nichesDown: 2, nicheMerges: [{ row: 0, column: 1, rows: 2, columns: 1 }] }
    const spots = unitSpots(boxes, 'Front')
    expect(spots).toHaveLength(5)
    expect(new Set(spots.map((s) => s.lamp[0])).size).toBe(3)
    for (const s of spots) expect(Math.max(...s.wash!.map((p) => p.y))).toBeCloseTo(s.lamp[1])
    expect(unitSpots({ ...boxes, topSpotlight: false }, 'Front')).toEqual([])
    const wall = { ...boxes, nichesAcross: 1, nichesDown: 1, nicheMerges: null, fromFloorMm: null }
    expect(unitSpots(wall, 'Front')).toEqual([unitSpot(wall, 'Front')])
  })
})

describe('holes squeezed to a point (crash while typing a size, 15 Dec 2026)', () => {
  const tinyHex = { topShape: 'Hexagon', widthMm: 70, heightMm: 700 } as Parameters<typeof hexInner>[0]

  it('hasArea is false for a point, a line or NaN, true for a real outline', () => {
    expect(hasArea(hexPoints(300, 0, 700))).toBe(true)
    expect(hasArea([0, 1, 2, 3].map(() => ({ x: 5, y: 40 })))).toBe(false)
    expect(hasArea([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }])).toBe(false)
    expect(hasArea([{ x: NaN, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }])).toBe(false)
    expect(hasArea(hexInner(tinyHex))).toBe(true)
  })

  it('three.js crashes on a hole that is one point, and is fine once it is left out', () => {
    const outer = [[-40, 0], [40, 0], [40, 80], [-40, 80]].map(([x, y]) => new Vector2(x, y))
    const point = [0, 1, 2, 3].map(() => ({ x: 0, y: 40 }))
    const build = (withHole: boolean) => {
      const s = new Shape(outer)
      if (withHole) s.holes.push(new Path(point.map((p) => new Vector2(p.x, p.y))))
      return new ExtrudeGeometry(s, { bevelEnabled: false, depth: 10 })
    }
    expect(() => build(true)).toThrow()
    expect(() => build(hasArea(point))).not.toThrow()
  })
})

describe('niche panels and Dikko rails (task E.6, same cases as DesignLayoutTests)', () => {
  const niche = { widthMm: 1200, heightMm: 1200, depthMm: 450, baseHeightMm: 0, glassHeightMm: 1200, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null, fromFloorMm: 900, nichesAcross: 2, nichesDown: 2 }

  it('frames 2 x 2 openings 60 mm apart, rows are the levels, one prop per opening sits in its middle', () => {
    expect(nicheCells(niche, 'Front')).toMatchObject([
      { x0: -540, x1: -30, y0: 60, y1: 570 }, { x0: 30, x1: 540, y0: 60, y1: 570 },
      { x0: -540, x1: -30, y0: 630, y1: 1140 }, { x0: 30, x1: 540, y0: 630, y1: 1140 },
    ])
    const rows = levelsOf(niche, 'Front')
    expect(rows.map((l) => [l.shelf, l.y, l.clear])).toEqual([[0, 960, 510], [1, 1530, 510]])
    expect(arrange(rows[1]!, { lengthMm: 100, widthMm: 100, heightMm: 100 }, 2).map((p) => p.x)).toEqual([-285, 285])
    const parts = unitParts(niche, 'Front')
    expect(parts.filter((p) => p.part === 'glass')).toHaveLength(4)
    expect(parts.filter((p) => p.part === 'light')).toHaveLength(4)
  })

  it('has no openings on a shaped front, a counter or a single opening', () => {
    expect(nicheCells({ ...niche, topShape: 'RoundArch' }, 'Front')).toEqual([])
    expect(nicheCells(niche, 'Box')).toEqual([])
    expect(nicheCells({ ...niche, nichesAcross: 1, nichesDown: 1 }, 'Front')).toEqual([])
  })

  it('puts rails every 50 mm from the deck to the top of the glass, only on wall units without openings', () => {
    const dikko = { ...niche, widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, nichesAcross: 1, nichesDown: 1, railGapMm: 50 }
    const rails = railHeights(dikko, 'Front')
    expect([rails.length, rails[0], rails.at(-1)]).toEqual([23, 800, 1900])
    expect(unitParts(dikko, 'Front').filter((p) => p.part === 'board')).toHaveLength(23)
    expect(railHeights(dikko, 'Box')).toEqual([])
    expect(railHeights({ ...dikko, railGapMm: 0 }, 'Front')).toEqual([])
    expect(railHeights({ ...dikko, nichesAcross: 2 }, 'Front')).toEqual([])
  })
})

describe('roomView (task F.29)', () => {
  const M_ROOMS = [{ minX: 0, minY: 0, maxX: 5000, maxY: 4000 }, { minX: -200, minY: -900, maxX: 17000, maxY: 5200 }]
  it.each([0.5, 1, 1.6, 2.6])('shows every corner of the room at picture shape %d', (aspect) => {
    for (const room of M_ROOMS) {
      const { position, target } = roomView(room, 3000, aspect)
      const camera = new PerspectiveCamera(45, aspect, 0.05, 500)
      camera.position.set(...position)
      camera.lookAt(new Vector3(...target))
      camera.updateMatrixWorld()
      const reach = [[room.minX, room.minY, 3], [room.maxX, room.minY, 3], [room.minX, room.maxY, 3], [room.maxX, room.maxY, 0], [room.minX, room.maxY, 0]]
        .flatMap(([x, y, h]) => { const p = new Vector3(x! / 1000, h, y! / 1000).project(camera); return [Math.abs(p.x), Math.abs(p.y)] })
      expect(Math.max(...reach)).toBeLessThanOrEqual(1)
      expect(Math.max(...reach)).toBeGreaterThan(0.8) // and not from far away
    }
  })
})

it('a unit that hangs stands on the floor when it is free in a shop; a counter on its own keeps its height (tasks K.2b, K.6)', () => {
  const free = { unitTypeId: 1, fromFloorMm: 900, onWall: true, shelfHeights: '' }
  const values = { walls: [], freeUnits: [free, free] } as unknown as Parameters<typeof fromValues>[0]
  expect(fromValues(values).freeUnits[0]!.fromFloorMm).toBeNull()
  expect(fromValues(values, true).freeUnits[0]!.fromFloorMm).toBe(900)
  expect(values.freeUnits[0]!.fromFloorMm).toBe(900)
  const saved = { walls: [], freeUnits: [free] } as unknown as Parameters<typeof fromDesign>[0]
  expect(fromDesign(saved).freeUnits[0]!.fromFloorMm).toBeNull()
  expect(fromDesign({ ...saved, isCounter: true }).freeUnits[0]!.fromFloorMm).toBe(900)
})
