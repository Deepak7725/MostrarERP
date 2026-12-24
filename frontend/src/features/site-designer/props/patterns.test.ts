import { describe, expect, it } from 'vitest'
import type { SceneUnitShape } from '../scene/geometry'
import { footprints, overlap } from '../scene/overlaps'
import type { SceneTray } from '../scene/trays'
import { nicheCells } from '../scene/geometry'
import { align, alignRow, arrangeLevels, arrangeRow, layOut, PATTERNS, START, suggested, type Pattern } from './patterns'
import { levelsOf, piecesOf, riseAt, type PiecePosition, type Placement } from './props'

const showcase: SceneUnitShape = {
  widthMm: 1200, heightMm: 2100, depthMm: 600, baseHeightMm: 900, glassHeightMm: 900, shelfHeights: [450],
  boardCount: 0, boardLengthMm: null, boardWidthMm: null,
}
const ring = { id: 1, lengthMm: 60, widthMm: 50, heightMm: 80 }
const neck = { id: 2, lengthMm: 100, widthMm: 100, heightMm: 300 }
const props = [ring, neck]
const row = (over: Partial<Placement> = {}): Placement => ({ id: 7, propId: 1, shelf: 0, board: 0, quantity: 7, positions: null, bodyColourId: null, metalColourId: null, ...over })
const unit = (placements: Placement[], over: object = {}) => ({ ...showcase, placements, bases: [], trays: [] as SceneTray[], ...over })
const boxes = (list: PiecePosition[], { lengthMm: l, widthMm: w }: typeof ring) => list.map((q) => ({ x0: q.x - l / 2, x1: q.x + l / 2, z0: q.z - w / 2, z1: q.z + w / 2 }))
const apart = (list: ReturnType<typeof boxes>) => list.every((a, i) => list.slice(i + 1).every((b) => !overlap(a, b)))
const zs = (list: PiecePosition[]) => [...new Set(list.map((q) => q.z))].sort((a, b) => b - a)
const lay = (pattern: Pattern, n: number, size = ring, area = { x0: -580, x1: 580, z0: -280, z1: 290 }, o = {}) => layOut({ ...START, pattern, ...o }, size, n, [area])

describe('patterns (task F.52)', () => {
  it('never overlap, never stick out, never give more than asked, on any level size and count', () => {
    for (const pattern of PATTERNS) for (const size of [ring, neck]) for (const [w, d] of [[1160, 570], [1160, 260], [400, 400], [300, 110], [90, 90]]) for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 17, 40]) for (const o of [{}, { gap: 0 }, { gap: 9 }, { depth: 0 }, { depth: 1, flip: true }, { rows: 3 }]) {
      const area = { x0: -w! / 2 + 7, x1: w! / 2 + 7, z0: -d! / 2 - 3, z1: d! / 2 - 3 }
      const got = lay(pattern, n, size, area, o).pieces
      expect(got.length).toBeLessThanOrEqual(n)
      const b = boxes(got, size)
      const name = `${pattern} ${n} on ${w}x${d} ${JSON.stringify(o)}`
      expect(apart(b), name).toBe(true)
      expect(b.every((f) => f.x0 >= area.x0 - 1 && f.x1 <= area.x1 + 1 && f.z0 >= area.z0 - 1 && f.z1 <= area.z1 + 1), name).toBe(true)
      expect(got.every((q) => Number.isInteger(q.x) && Number.isInteger(q.z)), name).toBe(true)
    }
  })

  it('look like their names (the front has the larger z)', () => {
    const at = (p: Pattern, n: number, o = {}) => lay(p, n, ring, undefined, o).pieces.sort((a, b) => a.x - b.x)
    expect(zs(at('Rows', 7))).toHaveLength(1)
    const zig = at('ZigZag', 7).map((q) => q.z)
    expect(zig[0]).toBe(zig[2])
    expect(zig[0]).toBeGreaterThan(zig[1]!) // the ends stand in front
    const curve = at('Curve', 7).map((q) => q.z)
    expect(curve[3]).toBe(Math.min(...curve)) // open to the customer
    expect(curve[0]).toBe(curve[6])
    const v = at('V', 7).map((q) => q.z)
    expect(v[3]).toBe(Math.max(...v))
    const centre = at('Centre', 7)
    expect(centre[3]!.z).toBeGreaterThan(centre[2]!.z)
    expect(centre[3]!.x - centre[2]!.x).toBeGreaterThan(centre[2]!.x - centre[1]!.x)
    const slope = at('Diagonal', 5).map((q) => q.z)
    expect([...slope].sort((a, b) => a - b)).toEqual(slope)
    expect(at('Diagonal', 5, { flip: true }).map((q) => q.z)).toEqual([...slope].reverse())
    const perRow = (p: Pattern, n: number) => { const all = at(p, n); return zs(all).map((z) => all.filter((q) => q.z === z).length) }
    expect([perRow('Pyramid', 6), perRow('Pyramid', 7), perRow('Pyramid', 12)]).toEqual([[1, 2, 3], [3, 4], [3, 4, 5]])
    expect(perRow('Staggered', 7)).toEqual([4, 3])
    const all = at('Staggered', 8)
    const [front, back] = zs(all).map((z) => all.filter((q) => q.z === z).map((q) => q.x))
    expect(Math.abs(back![0]! - (front![0]! + front![1]!) / 2)).toBeLessThanOrEqual(1) // in the gaps
    const g = at('Groups', 7).map((q) => q.x)
    const gaps = g.slice(1).map((x, i) => x - g[i]!)
    expect(gaps.map((d) => d > gaps[0]! * 1.4)).toEqual([false, true, false, false, true, false]) // 2-3-2
  })

  it('stand in the middle of the free space, and closer, wider and deeper stop at the edges', () => {
    const { pieces, gap } = lay('Curve', 7)
    const xs = pieces.map((q) => q.x)
    expect(Math.abs(Math.min(...xs) + Math.max(...xs))).toBeLessThanOrEqual(1)
    const width = (o: object) => { const x = lay('Curve', 7, ring, undefined, o).pieces.map((q) => q.x); return Math.max(...x) - Math.min(...x) }
    expect(width({ gap: gap * 0.8 })).toBeLessThan(width({}))
    expect(width({ gap: 50 })).toBe(width({ gap: 90 }))
    const deep = (d: number) => { const z = zs(lay('Curve', 7, ring, undefined, { depth: d }).pieces); return z[0]! - z.at(-1)! }
    expect(deep(1)).toBeGreaterThan(deep(0))
    expect(zs(lay('Rows', 7, ring, undefined, { rows: 2 }).pieces)).toHaveLength(2)
  })

  it('says why a pattern does not suit', () => {
    expect(lay('Centre', 6).why).toMatch(/odd/)
    expect(lay('Pyramid', 8).why).toMatch(/7 or 9/)
    expect(lay('Circle', 8, neck).why).toMatch(/low props/)
    expect(lay('Curve', 7, neck, { x0: -580, x1: 580, z0: -60, z1: 60 }).why).toMatch(/deep/)
    expect(lay('Curve', 3).why).toMatch(/5/)
  })
})

describe('a row arranged on its level', () => {
  const others = (u: ReturnType<typeof unit>, glass: 'Front' | 'Box' = 'Front') => footprints({ ...u, placements: [] }, glass, props)
  const placed = (u: ReturnType<typeof unit>, glass: 'Front' | 'Box' = 'Front') => piecesOf(u.placements[0]!, levelsOf(u, glass), props.find((p) => p.id === u.placements[0]!.propId))
  const tray = (over: Partial<SceneTray>): SceneTray => ({ trayTypeId: 1, shelf: 0, count: 1, padType: 'Ring', widthMm: 200, depthMm: 150, heightMm: 30, rows: 1, columns: 1, onBase: 0, ...over } as SceneTray)

  it('uses the full width behind a row of trays', () => {
    const u = unit([row()], { trays: [tray({ count: 5, fromLeftMm: 0, fromFrontMm: 0 })] })
    const got = arrangeRow(u, 'Front', props, 0, { ...START, pattern: 'Curve' })
    expect(got.fit).toBe(7)
    const after = { ...u, placements: got.placements }
    expect(boxes(placed(after), ring).some((b) => others(u).some((o) => overlap(o, b)))).toBe(false)
    const xs = placed(after).map((q) => q.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(500)
  })

  it('stands on both sides of something in the middle', () => {
    const base = { baseTypeId: null, shape: 'Rectangle', widthMm: 300, depthMm: 560, heightMm: 80, tiers: 1, stepMm: 0, print: 'None', onBase: 0, shelf: 0, fromLeftMm: null }
    const u = unit([row({ quantity: 6 })], { bases: [base] })
    const got = arrangeRow(u as never, 'Front', props, 0, { ...START, pattern: 'Rows' })
    const xs = placed({ ...u, placements: got.placements }).map((q) => q.x)
    expect([xs.filter((x) => x < 0).length, xs.filter((x) => x > 0).length]).toEqual([3, 3])
  })

  it('puts each prop wholly on one step, on the rails of a Dikko row, and inside the openings of a niche panel', () => {
    const steps = unit([row({ quantity: 9 })], { deckStyle: 'Stepped', deckSteps: 3, deckRiseMm: 120 })
    const deck = levelsOf(steps, 'Front')[0]!
    for (const pattern of ['Rows', 'Staggered', 'Pyramid', 'Groups'] as const) {
      const got = arrangeRow(steps, 'Front', props, 0, { ...START, pattern })
      expect(got.fit, pattern).toBe(9)
      for (const q of got.placements[0]!.positions!) expect(riseAt(deck, q.z - 24)).toBe(riseAt(deck, q.z + 24))
    }
    expect(arrangeRow(steps, 'Front', props, 0, { ...START, pattern: 'Curve' }).why).toMatch(/steps/)

    const rails = unit([row({ shelf: 1, quantity: 5 })], { railGapMm: 50, shelfHeights: [300], glassHeightMm: 0 })
    const hung = arrangeRow(rails, 'Front', props, 0, { ...START, pattern: 'Centre' })
    expect(hung.fit).toBe(5)
    expect(zs(hung.placements[0]!.positions!)).toHaveLength(1)
    expect(arrangeRow(rails, 'Front', props, 0, { ...START, pattern: 'V' }).why).toMatch(/rails/)

    const niches = unit([row({ quantity: 6 })], { nichesAcross: 3, nichesDown: 2 })
    const cells = nicheCells(niches, 'Front')
    const inside = arrangeRow(niches, 'Front', props, 0, { ...START, pattern: 'Rows' })
    expect(inside.fit).toBe(6)
    expect(boxes(inside.placements[0]!.positions!, ring).every((b) => cells.some((c) => b.x0 >= c.x0 - 1 && b.x1 <= c.x1 + 1))).toBe(true)
  })

  it('shares the props between the two sides of an L counter, clear of each other', () => {
    const l = unit([row({ quantity: 12 })], { widthMm: 1800, depthMm: 1500, topShape: 'LShape', arm1DepthMm: 500, arm2DepthMm: 500, cornerSide: 'Right', heightMm: 1000, shelfHeights: [], glassHeightMm: 200, baseHeightMm: 800 })
    const got = arrangeRow(l as never, 'Box', props, 0, { ...START, pattern: 'Rows' })
    expect(got.fit).toBe(12)
    const f = footprints({ ...l, placements: got.placements } as never, 'Box', props)
    expect(apart(f)).toBe(true)
    const level = levelsOf(l as never, 'Box')[0]!
    expect(new Set(got.placements[0]!.positions!.map((q) => q.z < level.z0)).size).toBe(2)
  })

  it('keeps same-size props of another colour in the pattern, their counts and ids', () => {
    const u = unit([row({ quantity: 4 }), row({ id: 8, quantity: 3, bodyColourId: 5 })])
    const got = arrangeRow(u, 'Front', props, 1, { ...START, pattern: 'V' })
    expect(got.total).toBe(7)
    expect(got.placements.map((p) => [p.id, p.quantity, p.positions!.length])).toEqual([[7, 4, 4], [8, 3, 3]])
    expect(apart(boxes(got.placements.flatMap((p) => p.positions!), ring))).toBe(true)
  })

  it('stands clear of props of another size', () => {
    const u = unit([row(), row({ id: 8, propId: 2, quantity: 1, positions: [{ x: 0, z: 0 }] })])
    const got = arrangeRow(u, 'Front', props, 0, { ...START, pattern: 'Rows' })
    expect(apart(footprints({ ...u, placements: got.placements }, 'Front', props))).toBe(true)
    expect(got.placements[1]).toBe(u.placements[1])
  })

  it('says how many fit and leaves out only the ones that do not, from the tapped row', () => {
    const u = unit([row({ propId: 2, quantity: 60 })])
    const got = arrangeRow(u, 'Front', props, 0, { ...START, pattern: 'Rows' })
    expect([got.total, got.fit]).toEqual([60, 55]) // 11 across, 5 deep
    expect(got.placements[0]).toMatchObject({ quantity: 55 })
    expect(got.placements[0]!.positions).toHaveLength(55)
  })

  it('suggests a pattern in which every prop fits', () => {
    for (const quantity of [1, 2, 3, 4, 5, 6, 7, 8, 12]) for (const propId of [1, 2]) {
      const u = unit([row({ propId, quantity })])
      expect(arrangeRow(u, 'Front', props, 0, { ...START, pattern: suggested(u, 'Front', props, 0) }).fit).toBe(quantity)
    }
  })
})

describe('align tools', () => {
  const crooked = [{ x: -300, z: 10 }, { x: -120, z: 0 }, { x: 40, z: -14 }, { x: 260, z: 6 }]
  const level = levelsOf(showcase, 'Front')[0]!
  it('lines up the front, back or middle', () => {
    expect(align('Front', crooked, level, ring).map((q) => q.z)).toEqual([10, 10, 10, 10])
    expect(align('Back', crooked, level, ring).map((q) => q.z)).toEqual([-14, -14, -14, -14])
    expect(align('Middle', crooked, level, ring).map((q) => q.z)).toEqual([1, 1, 1, 1])
    expect(align('Front', crooked, level, ring).map((q) => q.x)).toEqual(crooked.map((q) => q.x))
  })
  it('keeps two rows two rows', () => {
    const two = [...crooked, { x: 0, z: -200 }, { x: 100, z: -190 }]
    expect(zs(align('Front', two, level, ring))).toEqual([10, -190])
  })
  it('makes equal gaps between the outer two, in the order they stand', () => {
    expect(align('Equal', [crooked[3]!, ...crooked.slice(0, 3)], level, ring).map((q) => q.x)).toEqual([260, -300, -113, 73])
  })
  it('refuses to push props into each other or into something else', () => {
    const u = unit([row({ quantity: 3, positions: [{ x: 0, z: 0 }, { x: 30, z: 60 }, { x: 200, z: 0 }] }), row({ id: 9, propId: 2, quantity: 1, positions: [{ x: -500, z: 0 }] })])
    expect(alignRow(u, 'Front', props, 0, 'Left')).toBeNull() // the neck stands there
    expect(alignRow(u, 'Front', props, 0, 'Front')).toBeNull() // two rows, each in line already
    expect(alignRow(u, 'Front', props, 0, 'Right')![0]!.positions![2]!.x).toBe(552)
  })
  it('puts the block in the middle or to a side of the level', () => {
    const mid = align('Centre', crooked, level, ring)
    expect([mid[0]!.x, mid[3]!.x]).toEqual([-280, 280])
    expect(align('Left', crooked, level, ring)[0]!.x).toBe(-552)
    expect(align('Right', crooked, level, ring)[3]!.x).toBe(552)
  })
})

describe('the same pattern on other levels', () => {
  it('keeps every count, and leaves and names a level where it does not suit', () => {
    const one = { ...unit([row(), row({ id: 8, shelf: 1, propId: 2, quantity: 5 })]), code: 'W1', unitTypeId: 1 }
    const two = { ...unit([row({ quantity: 2 }), row({ id: 9, shelf: 1, quantity: 9 })]), code: 'W2', unitTypeId: 1 }
    const got = arrangeLevels([{ path: 'walls.0.units.0', unit: one }, { path: 'walls.0.units.1', unit: two }] as never, () => 'Front', props, { ...START, pattern: 'Curve' })
    expect([got.levels, got.done, got.left]).toEqual([4, 3, ['W2 Deck']])
    expect(got.units.map((u) => u.placements.map((p) => p.quantity))).toEqual([[7, 5], [2, 9]])
    expect(got.units[1]!.placements[0]).toBe(two.placements[0])
  })
})

describe('found by the reviewers (task F.52)', () => {
  it('This unit follows the size of the tapped row, not the largest group', () => {
    const u = { ...unit([row({ quantity: 10, positions: Array.from({ length: 10 }, (_, i) => ({ x: -540 + i * 65, z: 200 })) }), row({ id: 9, propId: 2, quantity: 3, positions: [{ x: -300, z: -150 }, { x: 0, z: -150 }, { x: 300, z: -150 }] })]), code: 'W1', unitTypeId: 1 }
    const got = arrangeLevels([{ path: 'walls.0.units.0', unit: u }] as never, () => 'Front', props, { ...START, pattern: 'V' }, 2)
    expect(got.units[0]!.placements[0]).toBe(u.placements[0])
    expect(got.units[0]!.placements[1]).not.toBe(u.placements[1])
  })
  it('More rows and Fewer rows go one at a time, on steps and on an L counter', () => {
    const steps = unit([row({ quantity: 9 })], { deckStyle: 'Stepped', deckSteps: 3, deckRiseMm: 60 })
    const rows = (u: Parameters<typeof arrangeRow>[0], n: number | null) => arrangeRow(u, 'Front', props, 0, { ...START, pattern: 'Rows', rows: n }).rows
    expect([null, 3, 2, 1].map((n) => rows(steps, n))).toEqual([3, 3, 2, 1])
    const ell = unit([row({ quantity: 12 })], { widthMm: 1800, depthMm: 1500, topShape: 'LShape', cornerSide: 'Left', arm1DepthMm: 500, arm2DepthMm: 500, shelfHeights: [] })
    const own = arrangeRow(ell, 'Box', props, 0, { ...START, pattern: 'Rows' })
    expect(own.rows).toBe(1)
    expect(arrangeRow(ell, 'Box', props, 0, { ...START, pattern: 'Rows', rows: 2 }).rows).toBe(2)
  })
  it('a row of the same size with no count yet is left alone', () => {
    const empty = row({ id: 9, quantity: 0 })
    const u = unit([row(), empty])
    expect(arrangeRow(u, 'Front', props, 0, { ...START, pattern: 'V' }).placements[1]).toBe(empty)
    expect(alignRow(u, 'Front', props, 0, 'Left')![1]).toBe(empty)
  })
  it('the tidy buttons never make a touching row worse', () => {
    const wide = { widthMm: 2400 }
    const necks = row({ id: 9, propId: 2, quantity: 2, positions: [{ x: -1100, z: 0 }, { x: 1100, z: 0 }] })
    const u = unit([row({ quantity: 3, positions: [{ x: 0, z: 0 }, { x: 55, z: 0 }, { x: 300, z: 0 }] }), necks], wide)
    expect(alignRow(u, 'Front', props, 0, 'Left')).toBeNull()
    expect(alignRow(u, 'Front', props, 0, 'Right')).toBeNull()
    expect(alignRow(u, 'Front', props, 0, 'Equal')).not.toBeNull() // this one parts them
  })
})

it('stays quick beside many props at many depths', () => {
  const crowd = arrangeRow(unit([row({ quantity: 80 })], { widthMm: 2400 }), 'Front', props, 0, { ...START, pattern: 'Diagonal' }).placements[0]!
  const many = { ...crowd, quantity: 80, positions: Array.from({ length: 80 }, (_, i) => ({ x: -1150 + (i % 20) * 65, z: -230 + i * 5 })) }
  const u = unit([many, row({ id: 9, propId: 2, quantity: 6 })], { widthMm: 2400 })
  const start = performance.now()
  for (const pattern of PATTERNS) arrangeRow(u, 'Front', props, 1, { ...START, pattern })
  expect(performance.now() - start).toBeLessThan(1500) // about 0.2 s; it was 2.4 s
})
