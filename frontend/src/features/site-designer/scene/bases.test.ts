import { describe, expect, it } from 'vitest'
import { baseLevels, baseOutline, basesNotAllowed, baseTiers, baseWarnings, countBases, fromLeftOf, numbersAfterRemoving, propsAfterMove, propsRenumbered, traysRenumbered, withoutBase, withSubBase, type SceneBase } from './bases'
import { levelAt, levelKey, levelsOf, type Placement } from '../props/props'
import type { SceneUnitShape } from './geometry'
import { baseOnShelf, footprints, newBaseAt, overlapWarnings, spreadBases } from './overlaps'
import { thingMover } from './landing'
import type { SceneUnit } from './look'
import { trayFill, trayWarnings, type SceneTray } from './trays'

// Task E.8a: same numbers as the server's DesignLayoutTests.Bases_spread_across_the_deck_and_sub_bases_across_their_base.
const counter: SceneUnitShape = { widthMm: 1200, heightMm: 2100, depthMm: 600, baseHeightMm: 900, glassHeightMm: 300, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null }
const base = (onBase: number, widthMm: number, depthMm: number, heightMm: number, tiers = 1, stepMm = 40): SceneBase =>
  ({ onBase, shape: 'Rectangle', widthMm, depthMm, heightMm, tiers, stepMm, colourId: null, printBackdropId: null, printOn: 'None' })

describe('bases', () => {
  const bases = [base(0, 600, 500, 150, 3, 60), base(1, 120, 120, 80), base(1, 150, 130, 60), base(0, 500, 300, 40)]

  it('spreads bases across the deck and sub-bases across their base, one block per tier', () => {
    const tiers = baseTiers(counter, 'Box', bases)
    expect(tiers.map((t) => t.baseNo)).toEqual([1, 1, 1, 4, 2, 3])
    expect(tiers.map((t) => Math.round(t.x * 10) / 10)).toEqual([-264.7, -264.7, -264.7, 314.7, -354.7, -189.7])
    expect(tiers.map((t) => t.bottom)).toEqual([902, 952, 1002, 902, 1052, 1052])
    expect(tiers.map((t) => t.widthMm)).toEqual([600, 480, 360, 500, 120, 150])
    expect(tiers.map((t) => t.top)).toEqual([false, false, true, true, true, true])
  })

  it('warns when the bases need more room than the deck or their base', () => {
    expect(baseWarnings(counter, 'Box', bases)).toEqual([])
    expect(baseWarnings(counter, 'Box', [base(0, 800, 300, 40), base(0, 500, 300, 40), base(1, 900, 100, 20)])).toEqual([
      'The bases need 1300 mm across; the deck has 1188 mm.',
      'The sub-bases on base 1 need more than its top (800 mm).',
    ])
    expect(baseWarnings({ ...counter, glassHeightMm: 150 }, 'Box', bases)).toEqual(['Base 1 with its sub-bases is 230 mm tall; the deck has 148 mm free.'])
  })

  it('needs a flat deck', () => {
    expect(basesNotAllowed(counter)).toBeNull()
    expect(basesNotAllowed({ ...counter, deckStyle: 'Stepped' })).toBe('Bases need a flat deck.')
  })

  it('adds a sub-base after its base and removes a base with its sub-bases, keeping the others on their base', () => {
    const list = [base(0, 600, 600, 150), base(1, 100, 100, 50), base(0, 500, 300, 40), base(3, 100, 100, 50)]
    const added = withSubBase(list, 1, base(0, 80, 80, 30))
    expect(added.map((b) => [b.onBase, b.widthMm])).toEqual([[0, 600], [1, 100], [1, 80], [0, 500], [4, 100]])
    expect(withoutBase(added, 0).map((b) => [b.onBase, b.widthMm])).toEqual([[0, 500], [1, 100]])
    expect(withoutBase(added, 1).map((b) => [b.onBase, b.widthMm])).toEqual([[0, 600], [1, 80], [0, 500], [3, 100]])
  })

  it('draws rounded corners and a hexagon of the given size', () => {
    const rounded = baseOutline('Rounded', 400, 200)
    expect(Math.max(...rounded.map((p) => p.x))).toBeCloseTo(200)
    expect(Math.max(...rounded.map((p) => p.y))).toBeCloseTo(100)
    expect(rounded.some((p) => Math.abs(p.x) > 199 && Math.abs(p.y) > 99)).toBe(false) // no square corner
    expect(baseOutline('Hexagon', 300, 260)).toHaveLength(6)
  })
})

describe('countBases (task E.8b)', () => {
  it('groups the same type, size, colour, print and price, the way the quotation does', () => {
    const sub = { ...base(1, 120, 120, 50), baseTypeId: 7, rate: 100 }
    const rows = countBases([{ ...base(0, 450, 450, 90, 3), baseTypeId: 2, rate: 750 }, sub, { ...sub }, { ...sub, rate: 120 }])
    expect(rows.map((r) => [r.base.baseTypeId, r.base.rate, r.count])).toEqual([[2, 750, 1], [7, 100, 2], [7, 120, 1]])
  })

  // Task E.8c: props on bases, bases moved by hand.
  describe('by hand', () => {
    const moved = [{ ...base(0, 400, 300, 100), fromLeftMm: 0 }, base(1, 100, 100, 50)]
    const prop = (onBase: number, x: number): Placement => ({ id: null, propId: 1, shelf: 0, board: 0, onBase, quantity: 1, positions: [{ x, z: 0 }], bodyColourId: null, metalColourId: null })

    it('keeps a moved base where it was put; its sub-base goes with it', () => {
      expect(baseTiers(counter, 'Box', moved).map((t) => t.x)).toEqual([-394, -394])
      expect(fromLeftOf(counter, 'Box', moved, 0)).toBe(0)
      expect(fromLeftOf(counter, 'Box', moved, 1)).toBe(150) // spread evenly on its base's 400 mm top
    })

    it('makes each base top a level with the room left above it', () => {
      const tops = baseLevels(counter, 'Box', moved)
      expect(tops.map((l) => [l.label, l.onBase, l.x0, l.x1, l.y, l.clear])).toEqual([['Base 1', 1, -594, -194, 1002, 198], ['Sub-base 2', 2, -444, -344, 1052, 148]])
      const all = levelsOf({ ...counter, bases: moved }, 'Box')
      expect(all.map(levelKey)).toEqual(['s0', 'a1', 'a2'])
      // A prop dropped at base height lands on the base only right above it.
      expect(levelAt(all, 1010, all[0]!, -300).onBase).toBe(1)
      expect(levelAt(all, 1010, all[0]!, 300).onBase).toBeUndefined()
    })

    it('leaves the other spread bases where they are when one gets a fixed place (task F.23)', () => {
      const spread = [base(0, 300, 300, 50), base(0, 200, 300, 50), base(0, 250, 300, 50)]
      const x = (list: SceneBase[]) => baseTiers(counter, 'Box', list).map((t) => t.x)
      const next = [spread[0]!, { ...spread[1]!, fromLeftMm: fromLeftOf(counter, 'Box', spread, 1) + 10 }, spread[2]!]
      expect([x(next)[0], x(next)[2]]).toEqual([x(spread)[0], x(spread)[2]])
      // A spread base that already overlaps a fixed one has the same warning once it is moved, so the stick-out guard lets it be pulled away.
      const over = [{ ...base(0, 700, 300, 50), fromLeftMm: 100 }, base(0, 400, 300, 50)]
      expect(baseWarnings(counter, 'Box', over)).toEqual(['Base 1 and base 2 overlap.'])
      expect(baseWarnings(counter, 'Box', [over[0]!, { ...over[1]!, fromLeftMm: fromLeftOf(counter, 'Box', over, 1) + 10 }])).toEqual(['Base 1 and base 2 overlap.'])
    })

    it('carries props placed by hand along with their base', () => {
      const next = [{ ...moved[0]!, fromLeftMm: 100 }, moved[1]!]
      const after = propsAfterMove(counter, 'Box', moved, next, [prop(1, -394), prop(2, -394), prop(0, 0)])
      expect(after.map((p) => p.positions![0]!.x)).toEqual([-294, -294, 0])
      // Task F.23: moved and undone lands exactly back, also from a spread place at half a mm (here 446.5).
      const spread = [base(0, 295, 300, 50)]
      const put = [{ ...spread[0]!, fromLeftMm: 460 }]
      const there = propsAfterMove(counter, 'Box', spread, put, [prop(1, 0)])
      expect(there[0]!.positions![0]!.x).toBe(14)
      expect(propsAfterMove(counter, 'Box', put, spread, there)[0]!.positions![0]!.x).toBe(0)
    })

    it('sends props on a removed base back to the deck and renumbers the rest', () => {
      const list = [base(0, 300, 300, 50), base(1, 100, 100, 50), base(0, 300, 300, 50), base(3, 100, 100, 50)]
      const to = numbersAfterRemoving(list, 0)
      expect([1, 2, 3, 4].map(to)).toEqual([0, 0, 1, 2])
      const after = propsRenumbered([prop(1, 5), prop(4, 5), prop(0, 5)], to)
      expect(after.map((p) => [p.onBase, p.positions])).toEqual([[0, null], [2, [{ x: 5, z: 0 }]], [0, [{ x: 5, z: 0 }]]])
      // 21 Dec 2026: trays on a base follow it the same way (back to the deck, spread, when it goes).
      expect(traysRenumbered([{ onBase: 1, fromLeftMm: 10 }, { onBase: 4, fromLeftMm: 10 }], to)).toEqual([{ onBase: 0, shelf: 0, fromLeftMm: null, fromFrontMm: null }, { onBase: 2, fromLeftMm: 10 }])
    })

    it('warns when a moved base runs past the deck or onto another base', () => {
      expect(baseWarnings(counter, 'Box', [{ ...base(0, 400, 300, 40), fromLeftMm: 900 }])).toEqual(['Base 1 runs past the deck.'])
      expect(baseWarnings(counter, 'Box', [{ ...base(0, 400, 300, 40), fromLeftMm: 0 }, { ...base(0, 400, 300, 40), fromLeftMm: 100 }])).toEqual(['Base 1 and base 2 overlap.'])
    })
  })
})

// Task F.36: same numbers as DesignLayoutTests.Bases_on_a_shelf_stand_there_with_its_room_and_leave_the_deck_as_it_was.
describe('on a shelf (task F.36)', () => {
  const showcase: SceneUnitShape = { ...counter, glassHeightMm: 1000, shelfHeights: [400, 800] }
  const on = (shelf: number, b: SceneBase, fromLeftMm: number | null = null): SceneBase => ({ ...b, shelf, fromLeftMm })
  const deckBase = base(0, 300, 200, 100)
  const levels = levelsOf(showcase, 'Front')
  const [deck, shelf1] = [levels[0]!, levels[1]!]
  const bust = { id: 7, lengthMm: 100, widthMm: 100, heightMm: 100 }
  const prop = (more: Partial<Placement>): Placement => ({ id: null, propId: 7, shelf: 0, board: 0, onBase: 0, quantity: 1, positions: null, bodyColourId: null, metalColourId: null, ...more })
  const tray = (more: Partial<SceneTray>): SceneTray => ({ shelf: 0, onBase: 0, count: 1, padType: 'RingSlot', widthMm: 200, depthMm: 150, heightMm: 40, rows: 2, columns: 2, colourId: null, padColourId: null, standing: false, fromLeftMm: null, ...more } as SceneTray)

  it('stands on its shelf with that shelf\'s room; the deck bases stay as they were', () => {
    const list = [deckBase, on(1, base(0, 400, 200, 60)), base(2, 100, 100, 50)]
    const tiers = baseTiers(showcase, 'Front', list)
    expect(tiers[0]).toEqual(baseTiers(showcase, 'Front', [deckBase])[0])
    expect([tiers[1]!.bottom, tiers[1]!.z]).toEqual([shelf1.y, (shelf1.z0 + shelf1.z1) / 2])
    expect(baseLevels(showcase, 'Front', list).map((l) => l.clear)).toEqual([deck.clear - 100, shelf1.clear - 60, shelf1.clear - 110])
    expect(baseWarnings(showcase, 'Front', list)).toEqual([])
    expect(footprints({ ...showcase, bases: list }, 'Front', []).map((f) => f.surface)).toEqual(['s0', 's1', 'a2'])
  })

  it('checks height, width and neighbours level by level', () => {
    const room = Math.floor(shelf1.clear)
    expect(baseWarnings(showcase, 'Front', [on(1, base(0, 400, 200, 350)), base(1, 100, 100, 50)])).toEqual([`Base 1 with its sub-bases is 400 mm tall; Shelf 1 has ${room} mm free.`])
    const wide = base(0, 700, 200, 50)
    expect(baseWarnings(showcase, 'Front', [wide, on(1, wide)])).toEqual([])
    expect(baseWarnings(showcase, 'Front', [on(1, wide), on(1, wide)])).toEqual([`The bases need 1400 mm across; Shelf 1 has ${Math.round(shelf1.x1 - shelf1.x0)} mm.`])
    expect(baseWarnings(showcase, 'Front', [{ ...wide, fromLeftMm: 0 }, on(1, wide, 0)])).toEqual([])
    expect(baseWarnings(showcase, 'Front', [on(1, wide, 900)])).toEqual(['Base 1 runs past Shelf 1.'])
    const slide = (shelf: number) => thingMover({ ...showcase, bases: [on(1, wide, 100)], trays: [tray({ shelf, fromLeftMm: 850 })], placements: [] } as unknown as SceneUnit, 'Front', [], { unit: 'freeUnits.0', rotationY: 0, base: 0 }, () => [])!.why({ dx: 200, dz: 0 })
    expect(slide(1)).toBe('Something is in the way')
    expect(slide(0)).toBeNull() // the tray is on the deck
  })

  it('keeps a base whose shelf is gone, without a crash, and names it', () => {
    const list = [on(3, base(0, 400, 200, 60), 100), base(1, 100, 100, 50), on(3, base(0, 100, 100, 50), 0), deckBase]
    expect(baseTiers(showcase, 'Front', list).map((t) => t.baseNo)).toEqual([4])
    expect(baseWarnings(showcase, 'Front', list)).toEqual([1, 3].map((n) => `Base ${n}: Shelf 3 is not on this unit any more: choose another level under On.`))
    expect(fromLeftOf(showcase, 'Front', list, 0)).toBe(0)
    // Props on the last base keep their own base's place, whatever is missing before it.
    const moved = propsAfterMove(showcase, 'Front', list, [list[0]!, list[1]!, list[2]!, { ...deckBase, fromLeftMm: 0 }], [prop({ onBase: 4, positions: [{ x: 0, z: 0 }] })])
    expect(moved[0]!.positions).toEqual([{ x: Math.round(deck.x0 + 150 - (deck.x0 + deck.x1) / 2), z: 0 }])
  })

  it('never on a Dikko board\'s rows; on a stepped deck only the shelves', () => {
    expect(baseTiers({ ...showcase, railGapMm: 50 }, 'Front', [on(1, deckBase)])).toEqual([])
    expect(baseWarnings({ ...showcase, railGapMm: 50 }, 'Front', [on(1, deckBase)])).toEqual(["Base 1: A Dikko board's rows cannot hold bases."])
    const stepped = { ...showcase, deckStyle: 'Stepped' as const, bases: [on(1, deckBase)] }
    expect(trayWarnings(stepped, 'Front', [tray({ onBase: 1 })])).toEqual([])
  })

  it('moves to another level with everything on it, front to back too, and exactly back', () => {
    const start = { ...showcase, bases: [on(0, base(0, 400, 200, 60), 100), base(1, 100, 100, 50)], placements: [prop({ onBase: 1, positions: [{ x: -300, z: 10 }] }), prop({ onBase: 2 })], trays: [tray({ onBase: 1 })] }
    const up = baseOnShelf(start, 'Front', [], 0, 1)
    expect(up.problems).toEqual([])
    expect(up.bases.map((b) => [b.shelf, b.fromLeftMm])).toEqual([[1, 100], [undefined, undefined]])
    const dz = Math.round((shelf1.z0 + shelf1.z1 - deck.z0 - deck.z1) / 2)
    expect(up.placements[0]!.positions![0]!.z).toBe(10 + dz)
    const back = baseOnShelf({ ...start, ...up }, 'Front', [], 0, 0)
    expect(back.placements).toEqual(start.placements)
    expect(back.bases[0]).toEqual(start.bases[0])
  })

  it('keeps the props\' own places when it leaves a shelf that is gone', () => {
    const full = { ...showcase, bases: [on(1, base(0, 600, 250, 60)), base(1, 120, 120, 50)], placements: [prop({ onBase: 1, positions: [{ x: -200, z: 6 }] })] }
    const u = { ...full, shelfHeights: [] }
    const moved = baseOnShelf(u, 'Front', [bust], 0, 0)
    expect(moved.problems).toEqual([])
    expect(moved.placements).toEqual(baseOnShelf(full, 'Front', [bust], 0, 0).placements)
  })

  it('takes the first free gap beside what stands on the new level, and says why when there is none', () => {
    const start = { ...showcase, bases: [on(0, base(0, 400, 200, 60))], trays: [tray({ shelf: 1, count: 3, fromLeftMm: 0 })] }
    const up = baseOnShelf(start, 'Front', [bust], 0, 1)
    expect(up.problems).toEqual([])
    expect(up.bases[0]!.fromLeftMm).toBe(600)
    expect(overlapWarnings({ ...start, ...up }, 'Front', [])).toEqual([])
    const full = baseOnShelf({ ...start, trays: [tray({ shelf: 1, count: 5, fromLeftMm: 0 })] }, 'Front', [bust], 0, 1)
    expect(full.problems.join()).toMatch(/overlap/)
    const tall = baseOnShelf({ ...start, trays: [], placements: [prop({ onBase: 1 })] }, 'Front', [{ ...bust, heightMm: 350 }], 0, 1)
    expect(tall.problems).toEqual([`Too tall for Base 1 on shelf 1: 350 mm, room for ${Math.floor(shelf1.clear - 60)} mm.`])
  })

  it('counts one row of trays beside a base in the middle, so the trays do not run into it', () => {
    const u = { ...showcase, bases: [on(0, base(0, 250, 250, 60))] }
    const t = tray({ widthMm: 350, depthMm: 250, fromLeftMm: 0 })
    const end = footprints(u, 'Front', [])[0]!.x0
    const count = trayFill(u, 'Front', t, end)
    expect(count).toBe(1)
    expect(overlapWarnings({ ...u, trays: [{ ...t, count }] }, 'Front', [])).toEqual([])
  })

  it('leaves props on other bases alone when a hexagon\'s shelf is gone (review)', () => {
    const hexagon: SceneUnitShape = { ...showcase, baseHeightMm: 100, glassHeightMm: 0, topShape: 'Hexagon', shelfHeights: [250, 900, 1700] }
    const bases = [on(1, base(0, 200, 200, 60), 50), on(3, base(0, 200, 200, 60), 50)]
    const tops = baseLevels(hexagon, 'Front', bases)
    const at = (i: number) => ({ x: Math.round((tops[i]!.x0 + tops[i]!.x1) / 2), z: 9 })
    const placements = [prop({ onBase: 1, positions: [at(0)] }), prop({ onBase: 2, positions: [at(1)] })]
    const moved = baseOnShelf({ ...hexagon, shelfHeights: [250, 900], bases, placements }, 'Front', [bust], 1, 2)
    expect(moved.problems).toEqual([])
    expect(moved.placements[0]!.positions).toEqual([at(0)])
  })

  it('takes hand-placed props along when two bases leave the same gone shelf, or are spread there first (last look)', () => {
    const full = { ...showcase, shelfHeights: [200, 400, 600], bases: [on(3, base(0, 300, 200, 40)), on(3, base(0, 300, 200, 40))] }
    const tops = baseLevels(full, 'Front', full.bases)
    const placements = [0, 1].map((i) => prop({ onBase: i + 1, positions: [{ x: Math.round((tops[i]!.x0 + tops[i]!.x1) / 2), z: 9 }] }))
    const cut = { ...full, shelfHeights: [200, 400], placements }
    const one = { ...cut, ...baseOnShelf(cut, 'Front', [bust], 0, 2) }
    expect(baseOnShelf(one, 'Front', [bust], 1, 1).problems).toEqual([])
    const byHand = { ...cut, bases: [on(3, base(0, 300, 200, 40), 50)], placements: [prop({ onBase: 1, positions: [{ x: Math.round(shelf1.x0 + 200), z: 9 }] })] }
    const bases = spreadBases(byHand, 'Front', [bust])
    const spread = { ...byHand, bases, placements: propsAfterMove(byHand, 'Front', byHand.bases, bases, byHand.placements) }
    expect(baseOnShelf(spread, 'Front', [bust], 0, 2).problems).toEqual([])
  })

  const niches: SceneUnitShape = { ...counter, baseHeightMm: 300, glassHeightMm: 0, nichesAcross: 2, nichesDown: 3 }

  it('keeps the props\' places when a base leaves a niche row that is gone (review)', () => {
    const u = { ...niches, bases: [on(2, base(0, 300, 200, 60), 100)], placements: [prop({ onBase: 1, positions: [{ x: -350, z: 30 }] })] }
    expect(baseOnShelf({ ...u, nichesDown: 2 }, 'Front', [bust], 0, 1).placements).toEqual(baseOnShelf(u, 'Front', [bust], 0, 1).placements)
    expect(baseOnShelf(u, 'Front', [bust], 0, 1).placements[0]!.positions).not.toBeNull()
  })

  it('moves a base into a free niche opening (review)', () => {
    const two = { ...niches, bases: [on(0, base(0, 300, 200, 60)), on(0, base(0, 300, 200, 60))] }
    expect(overlapWarnings(two, 'Front', [])).toEqual([])
    expect(baseOnShelf(two, 'Front', [], 0, 1).problems).toEqual([])
    expect(baseOnShelf({ ...niches, bases: [on(0, base(0, 300, 200, 60), 640)], trays: [tray({ shelf: 1, fromLeftMm: 700 })] }, 'Front', [], 0, 1).problems).toEqual([])
  })

  it('puts a new base on the deck, or on the first shelf with room when the deck is full (review)', () => {
    const slab = base(0, 400, 200, 60)
    const shelves = [0, 1, 2]
    expect(newBaseAt({ ...showcase, bases: [on(0, slab)] }, 'Front', [], slab, shelves)).toEqual({ shelf: 0, fromLeftMm: null })
    expect(newBaseAt({ ...showcase, bases: [on(0, slab), on(0, slab)] }, 'Front', [], slab, shelves)).toMatchObject({ shelf: 1 })
    expect(newBaseAt({ ...showcase, trays: [tray({ count: 5, fromLeftMm: 0 })] }, 'Front', [], slab, shelves)).toMatchObject({ shelf: 1 })
    expect(newBaseAt(showcase, 'Front', [], base(0, 3000, 200, 60), shelves)).toMatchObject({ shelf: 0 }) // no room anywhere: the check says why
    expect(newBaseAt(niches, 'Front', [], base(0, 300, 200, 60), [0, 1])).toMatchObject({ shelf: 0 })
    expect(baseWarnings(niches, 'Front', [{ ...slab, widthMm: 300, ...newBaseAt(niches, 'Front', [], base(0, 300, 200, 60), [0, 1]) }])).toEqual([])
  })

  it('spreads level by level and leaves a level where that does not fit (review)', () => {
    const slab = base(0, 300, 200, 60)
    const u = { ...showcase, bases: [on(0, slab, 0), on(1, slab, 700)], trays: [tray({ shelf: 1, count: 3, fromLeftMm: 0 })] }
    expect(spreadBases(u, 'Front', []).map((b) => b.fromLeftMm)).toEqual([null, 700])
    expect(spreadBases({ ...u, trays: [] }, 'Front', []).map((b) => b.fromLeftMm)).toEqual([null, null])
  })

  it('keeps two full rows of trays beside a base at the end (review)', () => {
    const u = { ...showcase, bases: [on(0, base(0, 50, 200, 60), 1130)] }
    const t = tray({ widthMm: 200, depthMm: 150, fromLeftMm: 0 })
    const count = trayFill(u, 'Front', t, footprints(u, 'Front', [])[0]!.x0)
    expect(count).toBeGreaterThan(5)
    expect(overlapWarnings({ ...u, trays: [{ ...t, count }] }, 'Front', [])).toEqual([])
  })

  it('keeps a second row of trays that clears the base beside it (last look)', () => {
    const u = { ...showcase, bases: [on(0, base(0, 250, 200, 60), 830)] }
    const t = tray({ widthMm: 300, depthMm: 250, fromLeftMm: 0 })
    const count = trayFill(u, 'Front', t, footprints(u, 'Front', [])[0]!.x0)
    expect(count).toBe(4)
    expect(overlapWarnings({ ...u, trays: [{ ...t, count }] }, 'Front', [])).toEqual([])
  })

  it('leaves what stood on a removed base on that shelf', () => {
    const list = [on(2, deckBase), deckBase]
    const to = numbersAfterRemoving(list, 0)
    expect(propsRenumbered([prop({ onBase: 1 })], to, 2)).toMatchObject([{ onBase: 0, shelf: 2 }])
    expect(traysRenumbered([tray({ onBase: 1 })], to, 2)).toMatchObject([{ onBase: 0, shelf: 2 }])
  })
})
