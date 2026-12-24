// Task F.52 (owner, 24 Dec 2026): one-tap patterns for the props on one level, and the align tools. Plain functions, no Three.js.
// A pattern is saved as the positions props placed by hand already have, so nothing remembers which pattern it was.
import type { GlassStyle } from '../../design-library/designLibraryApi'
import { nicheCells, type SceneUnitShape } from '../scene/geometry'
import type { SceneBase } from '../scene/bases'
import type { SceneUnit } from '../scene/look'
import { footprints, freeStretches, inStrip, newIssues, overlap, surfaceOf } from '../scene/overlaps'
import type { SceneTray } from '../scene/trays'
import { roomFor } from './nextLevel'
import { boxOf, levelKey, levelsOf, piecesOf, placeProps, riseAt, type Box, type Level, type PiecePosition, type Placement, type PropSize, type UnitPath } from './props'

/** In the order of the picture buttons. */
export const PATTERNS = ['Rows', 'Centre', 'Staggered', 'ZigZag', 'Curve', 'V', 'Pyramid', 'Groups', 'Diagonal', 'Circle'] as const
export type Pattern = (typeof PATTERNS)[number]
export const PATTERN_NAMES: Record<Pattern, string> = {
  Rows: 'Rows', Centre: 'Centre piece', Staggered: 'Staggered', ZigZag: 'Zig-zag', Curve: 'Curve', V: 'V', Pyramid: 'Pyramid', Groups: 'Groups', Diagonal: 'Diagonal', Circle: 'Circle',
}

export interface PatternOptions {
  pattern: Pattern
  /** Clear gap as a share of the prop's length; null = the pattern's own. */
  gap: number | null
  /** 0 = as flat as it goes, 1 = the whole free depth; null = the pattern's own. */
  depth: number | null
  /** Rows only: at least this many rows; null = automatic (one on each step, else as few as hold them). */
  rows: number | null
  /** Diagonal: left to right; the others look the same both ways, so they turn front to back. */
  flip: boolean
}
export const START: Omit<PatternOptions, 'pattern'> = { gap: null, depth: null, rows: null, flip: false }

/** Props at least this high hide what stands behind them. */
const TALL_MM = 180
/** Clear of the glass, trays and bases where there is room for it. */
const EDGE_MM = 20
const CLEAR_MM = 10
const GAPS: Record<Pattern, number> = { Rows: 0, Centre: 0.3, Staggered: 0.6, ZigZag: 0.3, Curve: 0.3, V: 0.3, Pyramid: 0.5, Groups: 0.15, Diagonal: 0.25, Circle: 0.3 }

/** A free rectangle; `lines` = the only depths props may stand at (steps, front first; a Dikko row's rails); `turned` = an L's arm 2. */
export interface Area extends Box {
  lines?: { z: number[]; on: 'steps' | 'rails' }
  /** From this area's own frame back to the unit's. */
  back?: (q: PiecePosition) => PiecePosition
}

/** u = column (1 = one pitch), r = row (0 = front), f = how far back within the row's own depth (0…1). */
interface Slot { u: number; r: number; f: number }

/** Row lengths that go up by one towards the back: 7 = 3 + 4, 12 = 3 + 4 + 5. */
const pyramidOf = (n: number, rows: number) => {
  const front = (n - (rows * (rows - 1)) / 2) / rows
  return front >= 1 && Number.isInteger(front) ? Array.from({ length: rows }, (_, r) => front + r) : null
}
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const canPyramid = (n: number) => upTo(n).some((m) => m > 1 && pyramidOf(n, m))

/** Threes and twos, the same from both ends: 7 = 2-3-2. */
export function groupsOf(n: number): number[] {
  if (n <= 3) return [n]
  if (n === 5) return [2, 1, 2]
  let k = Math.ceil(n / 3)
  if (k % 2 === 0 && (3 * k - n) % 2) k++
  const out = Array<number>(k).fill(3)
  const twos = 3 * k - n
  if (twos % 2) out[(k - 1) / 2] = 2
  for (let i = 0; i < Math.floor(twos / 2); i++) out[i] = out[k - 1 - i] = 2
  return out
}

/** The column of each of c props on a row of k columns, symmetrical where that is possible. */
function columns(k: number, c: number): number[] {
  const mid = (k - 1) / 2
  if ((k - c) % 2 === 0) return upTo(c).map((i) => i - 1 + (k - c) / 2 - mid)
  if (k % 2) return upTo(c + 1).map((i) => i - 1 + (k - c - 1) / 2 - mid).filter((u) => u !== 0)
  return upTo(c).map((i) => i - 1 - mid)
}

/** Every prop's place in the pattern on m rows, or null when it has no such form. */
function slotsOf(pattern: Pattern, n: number, m: number): Slot[] | null {
  const even = Array.from({ length: m }, (_, r) => Math.floor(n / m) + (r < n % m ? 1 : 0))
  const centred = (counts: number[], shift: (r: number) => number = () => 0) => counts.flatMap((c, r) => upTo(c).map((i) => ({ u: i - 1 - (c - 1) / 2 + shift(r), r, f: 0 })))
  switch (pattern) {
    case 'Rows': return centred(even)
    case 'Staggered': return m < 2 ? null : centred(even, (r) => ((even[0]! - even[r]! + r) % 2 ? 0.5 : 0))
    case 'Pyramid': {
      const rows = m > 1 && pyramidOf(n, m)
      return rows ? centred(rows) : null
    }
    case 'Groups': return even.flatMap((c, r) => {
      const us = groupsOf(c).flatMap((size, g, all) => upTo(size).map((i) => i - 1 + all.slice(0, g).reduce((a, b) => a + b + 0.75, 0)))
      return us.map((u) => ({ u: u - us.at(-1)! / 2, r, f: 0 }))
    })
    case 'Centre': return m > 1 ? null : columns(n, n).map((u) => ({ u: u + Math.sign(u) / 2, r: 0, f: u ? 1 : 0 }))
    case 'Circle': return null
    default: {
      let k = Math.ceil(n / m)
      if (m > 1 && k % 2 === 0 && (n - (m - 1) * k) % 2 && n - (m - 1) * (k + 1) > 0) k++ // so the short back row stands in the middle too
      return Array.from({ length: m }, (_, r) => columns(k, Math.min(k, n - r * k)).map((u) => {
        const t = k > 1 ? u / ((k - 1) / 2) : 0
        const f = pattern === 'ZigZag' ? Math.round(u + (k - 1) / 2) % 2 : pattern === 'Curve' ? 1 - t * t : pattern === 'V' ? Math.abs(t) : (1 - t) / 2
        return { u, r, f }
      })).flat()
    }
  }
}

/** Why this pattern does not suit so many of these props here; null = it does. */
function unsuited(pattern: Pattern, n: number, size: PropSize, area: Area): string | null {
  const least = { Rows: 1, Centre: 3, Staggered: 5, ZigZag: 3, Curve: 5, V: 3, Pyramid: 3, Groups: 4, Diagonal: 3, Circle: 6 }[pattern]
  const on = area.lines?.on
  if (on === 'rails' && !['Rows', 'Centre', 'Groups'].includes(pattern)) return 'Not on rails'
  if (on === 'steps' && !['Rows', 'Staggered', 'Pyramid', 'Groups'].includes(pattern)) return 'Not on steps'
  if (n < least) return `Needs ${least} or more`
  if (pattern === 'Centre' && n % 2 === 0) return 'Needs an odd number'
  if (pattern === 'Pyramid' && !canPyramid(n)) return n === 4 ? 'Needs 3 or 5' : `Needs ${n - 1} or ${n + 1}`
  if (pattern === 'Circle' && (size.heightMm ?? 0) >= TALL_MM) return 'Only for low props'
  return null
}

interface Laid { pieces: PiecePosition[]; gap: number; depth: number; rows: number }
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(lo, v))

/** All n props in the pattern in one free rectangle, or null when they do not fit. Columns are a prop's length apart and rows its width, so nothing touches. */
function layOne(o: PatternOptions, size: PropSize, n: number, area: Area): Laid | null {
  const [L, W] = [size.lengthMm || 1, size.widthMm || 1]
  const [x, z] = [(area.x0 + area.x1) / 2, (area.z0 + area.z1) / 2]
  const lines = area.lines?.z
  const profile = ['Centre', 'ZigZag', 'Curve', 'V', 'Diagonal'].includes(o.pattern)
  // First with room round and between the props, then as tight as it goes.
  for (const roomy of [true, false]) {
    const [A, T] = [area.x1 - area.x0 - (roomy ? 2 * EDGE_MM : 0), area.z1 - area.z0 - (roomy ? 2 * EDGE_MM : 0) - W]
    if (o.pattern === 'Circle') {
      const ring = circle(o, L, W, n, A, T)
      if (ring) return { ...ring, pieces: ring.pieces.map((q) => ({ x: Math.round(x + q.x), z: Math.round(z + q.z) })) }
      continue
    }
    const most = lines ? lines.length : Math.floor((T + W) / W + 1e-6)
    const counts = upTo(Math.min(n, most)).filter((m) => o.pattern !== 'Rows' || m >= Math.min(o.rows ?? 1, n, most))
    // Rows on steps: one on each step, as Auto does. A pyramid: as many rows as it can have.
    if (o.pattern === 'Pyramid' || (o.pattern === 'Rows' && area.lines?.on === 'steps' && o.rows === null)) counts.reverse()
    for (const m of counts) {
      const slots = slotsOf(o.pattern, n, m)
      if (!slots?.length) continue
      const us = slots.map((s) => s.u)
      const e = Math.max(...us) - Math.min(...us)
      const widest = e ? (A - L) / e : L * 1000
      if (A < L || widest < L * (roomy ? 1.25 : 1)) continue
      // Rows spread over the whole width like Auto; the others stand together, but not lost in the middle of a wide shelf.
      const own = o.pattern === 'Rows' ? A / (e + 1) : Math.max(L * (1 + GAPS[o.pattern]), Math.min(2.5 * L, (0.6 * A) / Math.max(1, e)))
      const pitch = clamp(o.gap === null ? own : L * (1 + o.gap), Math.min(L + CLEAR_MM, widest), widest)
      const apart = W + (roomy ? CLEAR_MM : 0)
      const least = (m - 1) * apart + (profile && o.pattern !== 'Centre' ? (o.pattern === 'ZigZag' ? 0.4 * W : Math.max(40, 0.4 * W)) : 0)
      if (!lines && T < least) continue
      const span = e * pitch
      const rise = { Centre: 0.5 * W, ZigZag: 0.6 * W, Curve: Math.min(0.7 * T, 0.22 * span), V: Math.min(0.8 * T, 0.35 * span), Diagonal: 0.5 * W * e }[o.pattern as string] ?? 0
      const wanted = profile ? (m - 1) * apart + rise : (m - 1) * (W + Math.max(20, 0.3 * W))
      const free = Math.max(0, T - least)
      const depth = profile || m > 1 ? (o.depth ?? (free ? clamp((wanted - least) / free, 0, 1) : 0)) : 0
      const deep = least + depth * free
      const [row, back] = profile ? [apart, deep - (m - 1) * apart] : [m > 1 ? deep / (m - 1) : 0, 0]
      const turned = o.flip && o.pattern !== 'Rows' && o.pattern !== 'Groups'
      const at = slots.map((s) => {
        const [r, f] = turned && o.pattern !== 'Diagonal' ? [m - 1 - s.r, 1 - s.f] : [s.r, s.f]
        return { x: (turned && o.pattern === 'Diagonal' ? -s.u : s.u) * pitch, z: lines ? lines[r]! : -(r * row + f * back) }
      })
      const b = boxOf(at, 0, 0)!
      const pieces = at.map((q) => ({ x: Math.round(q.x - (b.x0 + b.x1) / 2 + x), z: Math.round(lines ? q.z : q.z - (b.z0 + b.z1) / 2 + z) }))
      return { pieces, gap: pitch / L - 1, depth, rows: m }
    }
  }
  return null
}

/** An oval through n props, as wide as it must be to keep them apart. */
function circle(o: PatternOptions, L: number, W: number, n: number, A: number, T: number): Laid | null {
  if (T < W || A < L) return null
  const round = (n * L * (1 + (o.gap ?? GAPS.Circle))) / Math.PI // across, for that gap
  const deep = o.depth === null ? Math.min(T, Math.max(W, round)) : W + o.depth * (T - W)
  const most = (A - L) / 2
  for (let a = clamp(round - deep / 2, L / 2, most); ; a = Math.min(most, a + 5)) {
    const pieces = Array.from({ length: n }, (_, i) => ({ x: a * Math.sin((2 * Math.PI * i) / n), z: (deep / 2) * Math.cos((2 * Math.PI * i) / n) }))
    const clear = pieces.every((p, i) => pieces.slice(i + 1).every((q) => Math.abs(p.x - q.x) >= L || Math.abs(p.z - q.z) >= W))
    if (clear) return { pieces, gap: Math.max(0, (Math.PI * (a + deep / 2)) / (n * L) - 1), depth: T > W ? (deep - W) / (T - W) : 0, rows: 1 }
    if (a >= most) return null
  }
}

export interface Layout extends Laid {
  /** Why nothing of the pattern can stand here; missing when at least some props fit. */
  why?: string
}

const holds = (a: Area, { lengthMm, widthMm }: PropSize) =>
  Math.floor((a.x1 - a.x0) / (lengthMm || 1)) * (a.lines?.z.length ?? Math.floor((a.z1 - a.z0) / (widthMm || 1)))

/** The most of n props the free areas take in this pattern: in the best one, or shared when others are about as good or it is not enough. */
export function layOut(o: PatternOptions, size: PropSize, n: number, areas: Area[]): Layout {
  const none = (why: string): Layout => ({ pieces: [], gap: 0, depth: 0, rows: 0, why })
  const list = areas.filter((a) => holds(a, size) > 0)
  if (!list.length) return none('No room')
  const reason = unsuited(o.pattern, n, size, list[0]!)
  if (reason) return none(reason)
  const total = (some: Area[]) => some.reduce((t, a) => t + holds(a, size), 0)
  const shared = (k: number, some: Area[]): Laid | null => {
    let [left, room] = [k, total(some)]
    const parts = some.map((a) => {
      const own = Math.round((left * holds(a, size)) / room)
      left -= own
      room -= holds(a, size)
      return own
    })
    const laid = some.map((a, i) => (parts[i] === 0 ? { pieces: [], gap: 0, depth: 0, rows: 0 } : unsuited(o.pattern, parts[i]!, size, a) ? null : layOne(o, size, parts[i]!, a)))
    if (laid.some((l) => !l)) return null
    return { ...laid[0]!, rows: Math.max(...laid.map((l) => l!.rows)), pieces: laid.flatMap((l, i) => l!.pieces.map((q) => some[i]!.back?.(q) ?? q)) }
  }
  // About as good as the best one (both sides of a base, the openings of a niche panel), and always both sides of an L.
  const like = list.filter((a, i) => holds(a, size) >= 0.8 * holds(list[0]!, size) || (!!a.back !== !!list[0]!.back && list.findIndex((b) => !!b.back === !!a.back) === i))
  const ways = [like, [list[0]!], list].filter((w, i, all) => all.findIndex((v) => v.length === w.length) === i)
  for (let k = Math.min(n, total(list)); k > 0; k--) {
    for (const way of ways) {
      const laid = shared(k, way)
      if (laid) return laid
    }
  }
  return none(wideEnough(o, size, list[0]!) ? 'Not deep enough' : 'Not wide enough')
}
/** True when the pattern's smallest form is wide enough: it is the depth that is missing. */
const wideEnough = (o: PatternOptions, size: PropSize, a: Area) => (a.x1 - a.x0) / (size.lengthMm || 1) >= (o.pattern === 'Staggered' || o.pattern === 'Pyramid' ? 2 : 3)

type Unit = SceneUnitShape & { bases?: SceneBase[]; trays?: SceneTray[]; placements: Placement[] }
type Props = (PropSize & { id: number })[]

/** The free rectangles of a level, best first: each time the one that holds the most of the props, then the largest. */
export function freeAreas(level: Level, taken: Box[], openings: { x0: number; x1: number }[], size: PropSize, n: number): Area[] {
  const W = size.widthMm || 1
  const steps = level.slope && level.slope.steps > 1 ? level.slope.steps : 0
  const deep = (level.z1 - level.z0) / Math.max(1, steps)
  const lines: Area['lines'] = level.hang ? { z: [Math.round(level.z0 + W / 2)], on: 'rails' }
    : steps ? { z: W <= deep ? Array.from({ length: steps }, (_, i) => Math.round(level.z1 - (i + 0.5) * deep)) : [], on: 'steps' } : undefined
  // Many props at many depths beside it: cuts every 10 mm, wide of each prop, or a tablet would wait for them.
  const near = taken.length > 20 ? 10 : 1
  const zones: { area: Box; back?: Area['back']; taken: Box[] }[] = (openings.length ? openings : [level]).map((c) => ({ area: { x0: Math.max(level.x0, c.x0), x1: Math.min(level.x1, c.x1), z0: level.z0, z1: level.z1 }, taken }))
  const arm = level.arm2
  if (arm) {
    // Arm 2 seen from its outer side: across = along the arm (as props.ts arranges it).
    const turn = (b: Box): Box => ({ x0: b.z0, x1: b.z1, z0: arm.facing < 0 ? -b.x1 : b.x0, z1: arm.facing < 0 ? -b.x0 : b.x1 })
    zones.push({ area: turn(arm), taken: taken.map(turn), back: (q) => ({ x: arm.facing * q.z, z: q.x }) })
  }
  const out: Area[] = []
  for (const zone of zones) {
    const { x0, x1, z0, z1 } = zone.area
    const boxes = [...zone.taken]
    for (let k = 0; k < 6; k++) { // never more useful places than that on one level
      const cuts = lines ? [z0, z1] : [...new Set([z0, z1, ...boxes.flatMap((b) => [Math.floor(b.z0 / near) * near, Math.ceil(b.z1 / near) * near])])].filter((z) => z >= z0 && z <= z1).sort((a, b) => a - b)
      const free = cuts.flatMap((a, i) => cuts.slice(i + 1).flatMap((b) => freeStretches(inStrip(boxes, a, b), x0, x1).map(([p, q]): Area => ({ x0: p, x1: q, z0: a, z1: b, lines, back: zone.back }))))
      const score = (a: Area) => Math.min(n, holds(a, size)) * 1e9 + (a.x1 - a.x0) * (a.z1 - a.z0)
      const best = free.filter((a) => holds(a, size) > 0).sort((a, b) => score(b) - score(a))[0]
      if (!best) break
      out.push(best)
      boxes.push(best)
    }
  }
  return out.sort((a, b) => holds(b, size) - holds(a, size))
}

export interface Arranged {
  /** The unit's rows with the pattern; the ones that do not fit are left out of it. */
  placements: Placement[]
  fit: number
  total: number
  gap: number
  depth: number
  rows: number
  why?: string
  /** The largest free rectangle, for the message. */
  room?: Box
}

/** The rows that stand in one pattern with row k: on its level, of the same size (another colour or a swapped prop too). */
export function sameSizeRows(u: Unit, props: Props, k: number): number[] {
  const p = u.placements[k]
  const sizeOf = (x: Placement) => { const s = props.find((y) => y.id === x.propId); return s?.lengthMm && s.widthMm ? `${s.lengthMm}x${s.widthMm}` : null }
  const size = p && sizeOf(p)
  return size ? u.placements.flatMap((x, i) => (levelKey(x) === levelKey(p) && sizeOf(x) === size ? [i] : [])) : []
}

/** What every pattern for row k starts from: its props in order and the free places of its level. Worked out once for all of them. */
export function rowRoom(u: Unit, glass: GlassStyle, props: Props, k: number) {
  const rows = sameSizeRows(u, props, k)
  const levels = levelsOf(u, glass)
  const level = levels.find((l) => u.placements[k] && levelKey(l) === levelKey(u.placements[k]))
  if (!level || !rows.length) return null
  const propOf = (i: number) => props.find((x) => x.id === u.placements[i]!.propId)!
  const size = { ...propOf(k), heightMm: Math.max(...rows.map((i) => propOf(i).heightMm ?? 0)) }
  // In the order they stand, so a gold one in the middle stays in the middle.
  const pieces = rows.flatMap((i) => piecesOf(u.placements[i]!, levels, propOf(i)).map((q) => ({ i, q }))).sort((a, b) => a.q.x - b.q.x || b.q.z - a.q.z)
  const taken = footprints({ ...u, placements: u.placements.filter((_, i) => !rows.includes(i)) }, glass, props).filter((f) => f.surface === surfaceOf(level, glass))
  const openings = [...new Map(nicheCells(u, glass).map((c) => [c.x0, { x0: c.x0, x1: c.x1 }])).values()]
  return { rows, pieces, size, tooTall: size.heightMm > level.clear, areas: freeAreas(level, taken, openings, size, pieces.length) }
}

/** Row k of the unit in a pattern, clear of everything else on its level. */
export function arrangeRow(u: Unit, glass: GlassStyle, props: Props, k: number, o: PatternOptions, room = rowRoom(u, glass, props, k)): Arranged {
  const none = { placements: u.placements, fit: 0, total: 0, gap: 0, depth: 0, rows: 0 }
  if (!room) return { ...none, why: 'No size' }
  const { pieces, size, areas } = room
  const total = pieces.length
  if (room.tooTall) return { ...none, total, why: 'Too tall' }
  const { pieces: spots, gap, depth, rows: deep, why } = layOut(o, size, total, areas)
  if (why) return { ...none, total, why, room: areas[0] }
  // Too many: the last ones of the tapped row are left out, then of the others.
  const out = new Set([...pieces].sort((a, b) => Number(a.i === k) - Number(b.i === k)).slice(spots.length))
  const stay = pieces.filter((p) => !out.has(p))
  const sorted = [...spots].sort((a, b) => a.x - b.x || b.z - a.z)
  const placements = u.placements.flatMap((p, i) => {
    if (!pieces.some((s) => s.i === i)) return [p] // not of this size, or its count is still blank
    const positions = stay.flatMap((s, j) => (s.i === i ? [sorted[j]!] : []))
    return positions.length ? [{ ...p, quantity: positions.length, positions }] : []
  })
  return { placements, fit: spots.length, total, gap, depth, rows: deep, room: areas[0] }
}

/** The pattern a row not placed by hand opens with: one that shows every prop. */
export function suggested(u: Unit, glass: GlassStyle, props: Props, k: number): Pattern {
  const tall = (props.find((x) => x.id === u.placements[k]?.propId)?.heightMm ?? 0) >= TALL_MM
  const order: Pattern[] = tall ? ['Curve', 'Centre', 'Rows'] : ['Staggered', 'ZigZag', 'Rows']
  const room = rowRoom(u, glass, props, k)
  return order.find((pattern) => { const a = arrangeRow(u, glass, props, k, { ...START, pattern }, room); return a.fit === a.total }) ?? 'Rows'
}

export const ALIGNS = ['Left', 'Centre', 'Right', 'Front', 'Middle', 'Back', 'Equal'] as const
export type Align = (typeof ALIGNS)[number]

/** Tidies props as they stand: the block to a side or the middle of the level; each row in one line; or equal gaps in each row. */
export function align(how: Align, pieces: PiecePosition[], level: Level, size: PropSize): PiecePosition[] {
  if (how === 'Left' || how === 'Centre' || how === 'Right') return placeProps(level, pieces, size, how) ?? pieces
  const out = [...pieces]
  const order = pieces.map((_, i) => i).sort((a, b) => pieces[b]!.z - pieces[a]!.z)
  const rows: number[][] = []
  for (const i of order) {
    const row = rows.at(-1)
    if (row && pieces[row.at(-1)!]!.z - pieces[i]!.z <= (size.widthMm || 1) / 2) row.push(i)
    else rows.push([i])
  }
  for (const row of rows) {
    const zs = row.map((i) => pieces[i]!.z)
    const z = how === 'Front' ? Math.max(...zs) : how === 'Back' ? Math.min(...zs) : Math.round(zs.reduce((a, b) => a + b, 0) / zs.length)
    const across = [...row].sort((a, b) => pieces[a]!.x - pieces[b]!.x)
    const [first, last] = [pieces[across[0]!]!.x, pieces[across.at(-1)!]!.x]
    across.forEach((i, k) => { out[i] = how === 'Equal' ? { ...pieces[i]!, x: across.length > 1 ? Math.round(first + (k * (last - first)) / (across.length - 1)) : first } : { ...pieces[i]!, z } })
  }
  return out
}

/** How many pairs of these props, all of one size on a flat level, overlap. */
const touching = (pieces: PiecePosition[], { lengthMm, widthMm }: PropSize) => {
  const boxes = pieces.map((q) => boxOf([q], lengthMm || 1, widthMm || 1)!)
  return boxes.reduce((t, a, i) => t + boxes.slice(i + 1).filter((b) => overlap(a, b)).length, 0)
}

/** Rows as they stand can be tidied on a flat level: not on an L's two sides or the rails, where they are not moved by hand either. */
export const canAlign = (level: Level | undefined) => !!level && !level.arm2 && !level.hang

/** The rows of k's size tidied in one go; null when nothing changes or more of them would then touch something, stand off the level or across a step. */
export function alignRow(u: Unit, glass: GlassStyle, props: Props, k: number, how: Align): Placement[] | null {
  const rows = sameSizeRows(u, props, k)
  const levels = levelsOf(u, glass)
  const level = levels.find((l) => u.placements[k] && levelKey(l) === levelKey(u.placements[k]))
  const size = props.find((x) => x.id === u.placements[k]?.propId)
  if (!level || !canAlign(level) || !size || !rows.length) return null
  const stand = rows.map((i) => piecesOf(u.placements[i]!, levels, size))
  const [was, now] = [stand.flat(), align(how, stand.flat(), level, size)]
  if (now.every((q, i) => q.x === was[i]!.x && q.z === was[i]!.z)) return null
  const room = roomFor({ ...u, placements: u.placements.filter((_, i) => !rows.includes(i)) }, glass, props, level, size)
  const across = (q: PiecePosition) => (level.slope?.steps ?? 0) > 1 && riseAt(level, q.z - size.widthMm! / 2 + 1) !== riseAt(level, q.z + size.widthMm! / 2 - 1)
  const bad = (list: PiecePosition[]) => touching(list, size) + list.filter((q) => !room.free([q]) || room.crosses(q) || across(q)).length
  if (bad(now) > bad(was)) return null
  let at = 0
  const next = rows.map((i, r) => ({ i, positions: now.slice(at, (at += stand[r]!.length)) }))
  return u.placements.map((p, i) => {
    const own = next.find((x) => x.i === i)
    return own?.positions.length ? { ...p, quantity: own.positions.length, positions: own.positions } : p
  })
}

export interface ArrangedLevels {
  units: { path: UnitPath; placements: Placement[] }[]
  levels: number
  done: number
  /** "W3 Shelf 2": levels where the pattern does not suit or not every prop fits; they stay as they are. */
  left: string[]
}

/** The same pattern on every filled level of these units, each with its own props and count: never one more or less. `like` = the prop that was tapped. */
export function arrangeLevels(units: { path: UnitPath; unit: SceneUnit }[], glassOf: (unitTypeId: number) => GlassStyle, props: Props, o: PatternOptions, like?: number): ArrangedLevels {
  const tapped = props.find((x) => x.id === like)
  const alike = (p: Placement) => { const s = props.find((x) => x.id === p.propId); return !!tapped && s?.lengthMm === tapped.lengthMm && s?.widthMm === tapped.widthMm }
  const out: ArrangedLevels = { units: [], levels: 0, done: 0, left: [] }
  for (const { path, unit } of units) {
    const glass = glassOf(unit.unitTypeId)
    let now = unit
    for (const level of levelsOf(unit, glass)) {
      // Several sizes on one level: the tapped prop's, else the one with the most props; the others stay where they stand.
      const rows = now.placements.flatMap((p, i) => (levelKey(p) === levelKey(level) ? [i] : []))
      if (!rows.length) continue
      out.levels++
      const many = (i: number) => sameSizeRows(now, props, i).reduce((t, j) => t + now.placements[j]!.quantity, 0)
      const k = rows.reduce((a, b) => (Number(alike(now.placements[b]!)) - Number(alike(now.placements[a]!)) || many(b) - many(a)) > 0 ? b : a)
      const got = arrangeRow(now, glass, props, k, o)
      const next = { ...now, placements: got.placements }
      if (got.total > 0 && got.fit === got.total && !newIssues(now, next, glass, props).length) {
        now = next
        out.done++
      } else out.left.push(`${unit.code || unit.name || 'Unit'} ${level.label}`)
    }
    if (now !== unit) out.units.push({ path, placements: now.placements })
  }
  return out
}
