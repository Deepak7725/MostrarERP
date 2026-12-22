import { describe, expect, it } from 'vitest'
import { baseLevels, baseOutline, basesNotAllowed, baseTiers, baseWarnings, countBases, fromLeftOf, numbersAfterRemoving, propsAfterMove, propsRenumbered, traysRenumbered, withoutBase, withSubBase, type SceneBase } from './bases'
import { levelAt, levelKey, levelsOf, type Placement } from '../props/props'
import type { SceneUnitShape } from './geometry'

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
      expect(traysRenumbered([{ onBase: 1, fromLeftMm: 10 }, { onBase: 4, fromLeftMm: 10 }], to)).toEqual([{ onBase: 0, fromLeftMm: null, fromFrontMm: null }, { onBase: 2, fromLeftMm: 10 }])
    })

    it('warns when a moved base runs past the deck or onto another base', () => {
      expect(baseWarnings(counter, 'Box', [{ ...base(0, 400, 300, 40), fromLeftMm: 900 }])).toEqual(['Base 1 runs past the deck.'])
      expect(baseWarnings(counter, 'Box', [{ ...base(0, 400, 300, 40), fromLeftMm: 0 }, { ...base(0, 400, 300, 40), fromLeftMm: 100 }])).toEqual(['Base 1 and base 2 overlap.'])
    })
  })
})
