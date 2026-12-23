import { describe, expect, it } from 'vitest'
import type { SceneBase } from '../scene/bases'
import type { SceneUnitShape } from '../scene/geometry'
import { footprints, overlap } from '../scene/overlaps'
import type { SceneTray } from '../scene/trays'
import { hasOtherLevel, nextLevel, type LevelMove } from './nextLevel'
import { levelsOf, movePiece, piecesOf, swapPiece, type Placement } from './props'

const bust = { id: 7, lengthMm: 200, widthMm: 150, heightMm: 120 }
const tall = { id: 8, lengthMm: 100, widthMm: 100, heightMm: 450 }
const props = [bust, tall]
const row = (more: Partial<Placement> = {}): Placement => ({ id: 5, propId: 7, shelf: 0, board: 0, onBase: 0, quantity: 3, positions: null, bodyColourId: null, metalColourId: null, ...more })
const tray = (more: Partial<SceneTray> = {}): SceneTray =>
  ({ shelf: 0, count: 2, padType: 'RingSlot', widthMm: 300, depthMm: 200, heightMm: 40, rows: 4, columns: 5, colourId: null, padColourId: null, onBase: 0, standing: false, fromLeftMm: null, fromFrontMm: null, ...more })
const base = (more: Partial<SceneBase> = {}): SceneBase =>
  ({ onBase: 0, shelf: 0, shape: 'Rectangle', widthMm: 300, depthMm: 200, heightMm: 50, tiers: 1, stepMm: 40, colourId: null, printBackdropId: null, printOn: 'None', fromLeftMm: null, ...more })
// Showcase: deck, then shelves at 500, 700 (only 190 mm under the next) and 900.
const showcase: SceneUnitShape = { widthMm: 1200, heightMm: 2000, depthMm: 450, baseHeightMm: 500, glassHeightMm: 0, shelfHeights: [500, 700, 900], boardCount: 0, boardLengthMm: null, boardWidthMm: null }
type U = SceneUnitShape & { bases?: SceneBase[]; trays?: SceneTray[]; placements: Placement[] }
const unit = (more: Partial<U> = {}): U => ({ ...showcase, placements: [], ...more })
const at = { unit: 'walls.0.units.0', rotationY: 0 } as const
const go = (u: U, thing: object, way: 1 | -1, glass: 'None' | 'Box' = 'None') => nextLevel(u, glass, props, { ...at, ...thing }, way)
const moved = (r: ReturnType<typeof go>) => { expect(r).toHaveProperty('level'); return r as LevelMove }
const total = (list: Placement[]) => list.reduce((n, p) => n + p.quantity, 0)
/** No two props on one level overlap, whichever line they are in. */
const clear = (u: U, glass: 'None' | 'Box' = 'None') => {
  const all = footprints(u, glass, props)
  return all.every((a, i) => all.slice(i + 1).every((b) => a.surface !== b.surface || !overlap(a, b)))
}

describe('next level (task F.37)', () => {
  it('moves a whole row up as it is and stays its own line beside what is there', () => {
    const u = unit({ placements: [row(), row({ id: 6, shelf: 1, quantity: 1, positions: [{ x: 0, z: 130 }] })] })
    const r = moved(go(u, { placement: 0 }, 1))
    expect(r.level.shelf).toBe(1)
    expect(r.placements!.map((p) => [p.id, p.shelf])).toEqual([[5, 1], [6, 1]])
    expect(total(r.placements!)).toBe(4)
    expect(clear({ ...u, placements: r.placements! })).toBe(true)
  })

  it('moves one prop where it stood, into the matching row there, and says which it is now', () => {
    const u = unit({ placements: [row(), row({ id: 6, shelf: 1, quantity: 1, positions: [{ x: -390, z: 0 }] })] })
    const r = moved(go(u, { placement: 0, piece: 1 }, 1))
    expect(r.placements).toHaveLength(2)
    expect(r.placements![0]).toMatchObject({ id: 5, shelf: 0, quantity: 2 })
    expect(r.placements![1]).toMatchObject({ id: 6, shelf: 1, quantity: 2 })
    expect(r.hit).toMatchObject({ placement: 1, piece: 1 })
    expect(r.placements![1]!.positions![1]!.x).toBe(0) // straight up
    expect(clear({ ...u, placements: r.placements! })).toBe(true)
  })

  it('the only one of its row keeps its line and its Auto place', () => {
    const r = moved(go(unit({ placements: [row({ quantity: 1 }), row({ id: 6, propId: 8, shelf: 2 })] }), { placement: 0, piece: 0 }, 1))
    expect(r.placements![0]).toMatchObject({ id: 5, shelf: 1, quantity: 1, positions: null })
    expect(r.hit).toMatchObject({ placement: 0, piece: 0 })
  })

  it('never puts a prop into another line of props: it finds a free place, else says there is no room', () => {
    const other = { ...bust, id: 9 }
    const full = (n: number) => unit({ placements: [row({ quantity: 1 }), row({ id: 6, propId: 9, shelf: 1, quantity: n })] })
    const to = (n: number) => nextLevel(full(n), 'None', [...props, other], { ...at, placement: 0, piece: 0 }, 1)
    const r = to(2) as LevelMove
    const all = footprints({ ...full(2), placements: r.placements! }, 'None', [...props, other])
    expect(all.every((a, i) => all.slice(i + 1).every((b) => !overlap(a, b)))).toBe(true)
    expect(r.level.shelf).toBe(1)
    expect((to(3) as LevelMove).passed).toBe('Shelf 1 has no room.')
  })

  it('passes a level that is too low, both ways, and says so', () => {
    const u = unit({ placements: [row({ propId: 8, quantity: 1 })] })
    const up = moved(go(u, { placement: 0 }, 1))
    expect([up.level.shelf, up.passed]).toEqual([3, 'It is too tall for Shelf 1. It is too tall for Shelf 2.'])
    const down = moved(go({ ...u, placements: up.placements! }, { placement: 0 }, -1))
    expect(down.level.shelf).toBe(0)
  })

  it('says why when there is no level, or none fits, and changes nothing', () => {
    expect(go(unit({ placements: [row({ shelf: 3 })] }), { placement: 0 }, 1)).toEqual({ why: 'There is no higher level for it.' })
    expect(go(unit({ placements: [row()] }), { placement: 0 }, -1)).toEqual({ why: 'There is no lower level for it.' })
    expect(go(unit({ shelfHeights: [600, 700], placements: [row({ propId: 8 })] }), { placement: 0 }, 1)).toMatchObject({ level: { shelf: 2 } })
    expect(go(unit({ shelfHeights: [600, 700], heightMm: 1500, placements: [row({ propId: 8 })] }), { placement: 0 }, 1)).toEqual({ why: 'It is too tall for Shelf 1. It is too tall for Shelf 2.' })
  })

  it('takes a base up with its sub-base, props and trays', () => {
    const u = unit({ bases: [base({ widthMm: 500 }), base({ onBase: 1, widthMm: 100, depthMm: 100, fromLeftMm: 0 }), base()], trays: [tray({ onBase: 3, count: 1 })], placements: [row({ onBase: 2, propId: 7, quantity: 1 })] })
    const r = moved(nextLevel(u, 'None', [{ ...bust, lengthMm: 80, widthMm: 80, heightMm: 60 }], { ...at, base: 0 }, 1))
    expect(r.bases!.map((b) => b.shelf ?? 0)).toEqual([1, 0, 0])
    const levels = levelsOf({ ...u, bases: r.bases }, 'None')
    expect(levels.find((l) => l.onBase === 2)).toMatchObject({ onShelf: 1 })
    expect(piecesOf(r.placements![0]!, levels, { ...bust, lengthMm: 80, widthMm: 80, heightMm: 60 })).toHaveLength(1)
  })

  it('a sub-base has no Up and Down; a unit with one level has none at all', () => {
    const u = unit({ bases: [base({ widthMm: 500 }), base({ onBase: 1, widthMm: 100 })] })
    expect(hasOtherLevel(u, 'None', { ...at, base: 0 })).toBe(true)
    expect(hasOtherLevel(u, 'None', { ...at, base: 1 })).toBe(false)
    expect(hasOtherLevel({ ...u, shelfHeights: [], placements: [row()] }, 'None', { ...at, placement: 0 })).toBe(false)
  })

  it('moves trays to a shelf beside what stands there, all of them', () => {
    const u = unit({ trays: [tray(), tray({ shelf: 1, count: 1, fromLeftMm: 0 })] })
    const r = moved(go(u, { tray: 0 }, 1))
    expect(r.trays![0]).toMatchObject({ shelf: 1, count: 2, onBase: 0 })
    expect(clear({ ...u, trays: r.trays })).toBe(true)
  })

  it('things on a base can leave it for the deck beside it; board to deck is no move', () => {
    const u = unit({ bases: [base({ widthMm: 300, fromLeftMm: 0 })], trays: [tray({ onBase: 1, count: 1 })], placements: [row({ onBase: 1, quantity: 1 })] })
    expect(moved(go(u, { tray: 0 }, -1)).trays![0]).toMatchObject({ shelf: 0, onBase: 0 })
    expect(moved(go(u, { placement: 0 }, -1)).placements![0]).toMatchObject({ shelf: 0, onBase: 0 })
    const boards = unit({ boardCount: 1, boardLengthMm: 600, boardWidthMm: 300, placements: [row({ board: 1, quantity: 1 })] })
    expect(go(boards, { placement: 0 }, -1)).toEqual({ why: 'There is no lower level for it.' })
    expect(moved(go(boards, { placement: 0 }, 1)).placements![0]).toMatchObject({ shelf: 1, board: 0 })
  })

  it('Dikko: props move between the hanging rows, trays and bases do not', () => {
    const u = unit({ railGapMm: 50, shelfHeights: [150, 500, 900], bases: [base({ widthMm: 200, fromLeftMm: 0 })], trays: [tray({ count: 1, fromLeftMm: 600 })], placements: [row({ shelf: 1 }), row({ shelf: 2, quantity: 1, propId: 8 })] })
    const r = moved(go(u, { placement: 0 }, 1))
    expect(r.level.label).toBe('Row 3') // row 2 is taken in the middle by another prop, unless it fits beside
    expect(hasOtherLevel(u, 'None', { ...at, base: 0 })).toBe(false)
    expect(hasOtherLevel(u, 'None', { ...at, tray: 0 })).toBe(false)
  })

  it('niches: a prop never lands across a divider, bases and trays use the rows', () => {
    const niche = unit({ widthMm: 1200, heightMm: 1600, baseHeightMm: 0, shelfHeights: [], nichesAcross: 3, nichesDown: 2, placements: [row({ quantity: 1, positions: [{ x: 0, z: 0 }] }), row({ id: 6, shelf: 1, quantity: 1, positions: [{ x: 0, z: 0 }], bodyColourId: 2 })] })
    const r = moved(go(niche, { placement: 0, piece: 0 }, 1))
    const x = r.placements![0]!.positions![0]!.x
    expect(clear({ ...niche, placements: r.placements! })).toBe(true)
    expect(Math.abs(x) < 95 || Math.abs(x) > 290).toBe(true)
  })

  it('an L counter with shelves: one prop of the side arm goes to the shelf on the same arm', () => {
    const l = unit({ widthMm: 2000, depthMm: 2000, heightMm: 1100, baseHeightMm: 100, glassHeightMm: 1000, shelfHeights: [450], topShape: 'LShape', arm1DepthMm: 500, arm2DepthMm: 500, cornerSide: 'Left', placements: [row({ quantity: 12 })] })
    const deck = levelsOf(l, 'Box')[0]!
    const side = piecesOf(l.placements[0]!, levelsOf(l, 'Box'), bust).findIndex((q) => q.z < deck.z0)
    expect(side).toBeGreaterThan(0)
    const r = moved(go(l, { placement: 0, piece: side }, 1, 'Box'))
    expect(total(r.placements!)).toBe(12)
    expect(r.placements![1]!.positions![0]!.z).toBeLessThan(deck.z0)
    expect(moved(go(l, { placement: 0 }, 1, 'Box')).placements![0]).toMatchObject({ shelf: 1, quantity: 12, positions: null })
  })

  it('review: a prop that leaves a saved row is a new row, never a second one with the same id', () => {
    const u = unit({ placements: [row()] })
    const levels = levelsOf(u, 'None')
    const ids = [
      moved(go(u, { placement: 0, piece: 1 }, 1)).placements!,
      movePiece(u.placements, levels, props, { placement: 0, piece: 1 }, levels[1]!, 0), // dragged on the elevation
      swapPiece(u.placements, levels, props, { placement: 0, piece: 1 }, 8),
    ].map((list) => list.map((p) => p.id))
    expect(ids).toEqual([[5, null], [5, null], [5, null]])
  })

  it('review: on an L counter a lone prop finds the free place beside what stands there', () => {
    const l = unit({ widthMm: 1800, depthMm: 1500, heightMm: 1100, baseHeightMm: 100, glassHeightMm: 1000, shelfHeights: [300], topShape: 'LShape', arm1DepthMm: 450, arm2DepthMm: 450, cornerSide: 'Left', placements: [row({ quantity: 1 }), row({ id: 6, propId: 9, shelf: 1, quantity: 1 })] })
    const sizes = [bust, { id: 9, lengthMm: 80, widthMm: 60, heightMm: 60 }]
    const r = nextLevel(l, 'Box', sizes, { ...at, placement: 0 }, 1) as LevelMove
    expect(r.placements?.[0]).toMatchObject({ id: 5, shelf: 1, quantity: 1 })
    const all = footprints({ ...l, placements: r.placements! }, 'Box', sizes)
    expect(overlap(all[0]!, all[1]!)).toBe(false)
  })

  it('review: a tray finds the free opening of a niche row', () => {
    const niche = unit({ widthMm: 1200, heightMm: 1200, baseHeightMm: 0, shelfHeights: [], nichesAcross: 3, nichesDown: 2, trays: [tray({ widthMm: 300, depthMm: 300, count: 1, fromLeftMm: 30 })], placements: [row({ shelf: 1, quantity: 1, positions: [{ x: -400, z: 0 }] })] })
    const r = moved(go(niche, { tray: 0 }, 1))
    expect(r.trays![0]).toMatchObject({ shelf: 1 })
    expect(clear({ ...niche, trays: r.trays })).toBe(true)
  })
})
