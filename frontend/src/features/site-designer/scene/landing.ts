import type { GlassStyle } from '../../design-library/designLibraryApi'
import { tracePlan } from '../plan/plan'
import { freeStretches, heightsOverlap, planUnits, snap, wallGaps } from '../plan/units'
import { boxOf, levelKey, levelsOf, onArm2, piecesOf, riseAt, shiftPieces, type Box, type PropSize } from '../props/props'
import type { UnitTypeOption } from '../siteDesignsApi'
import { baseName, baseTiers, fromLeftOf, propsAfterMove } from './bases'
import { dragTo, STEP_MM, type DragState, type GroupHit } from './drag'
import { nicheCells } from './geometry'
import type { SceneShop, SceneUnit } from './look'
import { footprints, overlap, surfaceOf } from './overlaps'
import { nudgeTrays, trayGroup, traySize } from './trays'

// Task F.52 (owner, 24 Dec 2026): see where it lands. While something is dragged in 3D the design is not touched; this file says
// where the see-through copy stands, whether it fits there and why not, what it lines up with and how far the next thing is.
// Everything in mm, in the frame the thing moves in: its unit's own, or the plan for a free-standing unit.

/** mm moved from where it stands: to the right and to the front (a free-standing unit: along the plan). */
export interface Spot {
  dx: number
  dz: number
}
type Line = [[number, number, number], [number, number, number]]
/** A line the thing's low edge, middle or high edge may line up with; no word = the thing just touches there. */
interface Mark {
  axis: 'x' | 'z'
  part: 'lo' | 'mid' | 'hi'
  at: number
  word: 'In line' | 'Middle' | ''
}
interface Near {
  mm: number
  to: 'the edge' | 'the next one' | 'the wall' | 'the end of the wall'
}

/** What may move, seen from above. */
export interface Mover {
  box: Box
  /** Its box there, when it is not just the box moved along: trays pack anew. */
  boxAt?: (to: Spot) => Box
  marks: Mark[]
  /** Left and right only. */
  across: boolean
  /** The unit with the thing put there. */
  look: (to: Spot) => SceneUnit
  /** Why it cannot stand there, in a few words; null = it can. */
  why: (to: Spot) => string | null
  near: (to: Spot) => Near | null
  /** Where a mark's guide line is drawn. */
  line: (m: Mark) => Line
}

export interface Landing extends Spot {
  why: string | null
  /** The last spot that fits: where it lands when let go now. */
  good: Spot
  guides: { word: string; line: Line }[]
  near: Near | null
}

/** One drag, or one hold of an arrow. Nothing is written before end(); a cancelled one is simply dropped. */
export interface Move {
  /** To the finger, pulled to a line within `magnet` mm. */
  to: (dx: number, dz: number, magnet: number) => Landing
  /** One step from the last spot that fits. */
  by: (dx: number, dz: number) => Landing
  end: () => void
  look: Mover['look']
}

const SNAP_PX = 10
/** The pull of a guide line: 10 screen px at this many mm a px, but 10 to 30 mm. */
export const magnetMm = (mmPerPx: number) => Math.min(30, Math.max(10, SNAP_PX * mmPerPx))

const keep = <T,>(find: (s: Spot) => T) => {
  const known = new Map<string, T>()
  return (s: Spot): T => {
    const key = `${s.dx},${s.dz}`
    if (!known.has(key)) known.set(key, find(s))
    return known.get(key)!
  }
}
const partOf = (b: Box, m: Mark) => {
  const [lo, hi] = m.axis === 'x' ? [b.x0, b.x1] : [b.z0, b.z1]
  return m.part === 'lo' ? lo : m.part === 'hi' ? hi : (lo + hi) / 2
}
const shifted = (b: Box, { dx, dz }: Spot): Box => ({ x0: b.x0 + dx, x1: b.x1 + dx, z0: b.z0 + dz, z1: b.z1 + dz })

/** `put` writes the design, once, at the end: where it lands, why the last spot asked for was refused (null = it was not), and whether the arrows moved it. */
export function startMove(m: Mover, put: (at: Spot, refused: string | null, arrows: boolean) => void): Move {
  const why = keep((s) => (s.dx || s.dz ? m.why(s) : null)) // where it stands now is never refused
  let state: DragState = { x: 0, z: 0, blockX: 0, blockZ: 0 }
  let refused: string | null = null
  let arrows = false
  let finger: Spot = { dx: 0, dz: 0 }
  const good = (): Spot => ({ dx: state.x, dz: state.z })
  const goTo = (s: Spot) => { state = { x: s.dx, z: s.dz, blockX: 0, blockZ: 0 } }

  /** mm to the nearest line, 0 when none is within reach: never more than a quarter of the thing. */
  const pull = (axis: Mark['axis'], s: Spot, magnet: number) => {
    const box = shifted(m.box, s)
    const reach = Math.min(magnet, (axis === 'x' ? box.x1 - box.x0 : box.z1 - box.z0) / 4)
    const best = m.marks.filter((k) => k.axis === axis).map((k) => k.at - partOf(box, k)).sort((a, b) => Math.abs(a) - Math.abs(b))[0]
    return best !== undefined && Math.abs(best) <= reach ? best : 0
  }
  const show = (s: Spot): Landing => {
    const box = m.boxAt?.(s) ?? shifted(m.box, s)
    const on = m.marks.filter((k) => k.word && Math.abs(partOf(box, k) - k.at) <= 0.5) // half a mm: spots are whole mm
    const one = (axis: Mark['axis']) => on.filter((k) => k.axis === axis).sort((a, b) => Number(b.word === 'Middle') - Number(a.word === 'Middle')).slice(0, 1)
    refused = why(s)
    return { ...s, why: refused, good: good(), guides: [...one('x'), ...one('z')].map((k) => ({ word: k.word, line: m.line(k) })), near: refused ? null : m.near(s) }
  }
  return {
    look: m.look,
    to: (dx, dz, magnet) => {
      const was = finger
      finger = { dx, dz: m.across ? 0 : dz }
      const [px, pz] = [pull('x', finger, magnet), m.across ? 0 : pull('z', finger, magnet)]
      const tries = [[px, pz], [px, 0], [0, pz], [0, 0]].map(([x, z]) => ({ dx: Math.round(dx + x!), dz: Math.round(finger.dz + z!) }))
      const fits = tries.find((s) => !why(s)) // a line never pulls it onto something
      if (fits) goTo(fits)
      else {
        // A fast finger skips spots: the last one that fits on its way here, then as near to it as it can, sliding along what is in the way.
        const [backX, backZ] = [was.dx - dx, was.dz - finger.dz]
        const steps = Math.min(100, Math.ceil(Math.hypot(backX, backZ) / STEP_MM))
        for (let k = 1; k < steps; k++) {
          const passed = { dx: snap(dx + (backX * k) / steps), dz: snap(finger.dz + (backZ * k) / steps) }
          if (!why(passed)) { goTo(passed); break }
        }
        let at = good()
        state = dragTo(finger, state, (x, z) => {
          const next = { dx: at.dx + x, dz: at.dz + z }
          if (why(next)) return false
          at = next
          return true
        })
      }
      return show(fits ?? finger)
    },
    by: (dx, dz) => {
      arrows = true
      const next = { dx: state.x + dx, dz: state.z + dz }
      if (!why(next)) goTo(next)
      return show(next)
    },
    end: () => put(good(), refused, arrows),
  }
}

/** The check's lines about a move, in a few words. */
export function shortReason(problems: string[]): string {
  const all = problems.join(' ')
  if (/niche divider/.test(all)) return 'Crosses a divider'
  if (/past the end of the wall/.test(all)) return 'Past the end of the wall'
  if (/Goes through/.test(all)) return 'Goes through a wall'
  if (/Overlaps another unit/.test(all)) return 'Another unit is there'
  if (/overlap/.test(all)) return 'Something is in the way'
  const covers = /: (Covers [^:]+)\.$/.exec(problems[0] ?? '')
  if (covers) return covers[1]!
  return /stand off|runs past|fit: |bases need/.test(all) ? 'Off the edge' : 'It does not fit here'
}

const unitOf = (shop: SceneShop, path: GroupHit['unit']) => {
  const [a, b] = path.match(/\d+/g)!.map(Number)
  return path.startsWith('walls') ? shop.walls[a!]?.units[b!] : shop.freeUnits[a!]
}
/** The shop with that unit as given; every other unit is the same object. */
export function withUnit(shop: SceneShop, path: GroupHit['unit'], unit: SceneUnit): SceneShop {
  const [a, b] = path.match(/\d+/g)!.map(Number)
  const put = (list: SceneUnit[], k: number) => list.map((u, i) => (i === k ? unit : u))
  return path.startsWith('walls')
    ? { ...shop, walls: shop.walls.map((w, i) => (i === a ? { ...w, units: put(w.units, b!) } : w)) }
    : { ...shop, freeUnits: put(shop.freeUnits, a!) }
}

const marksOf = (boxes: Box[], word: Mark['word'], axes: Mark['axis'][]): Mark[] =>
  boxes.flatMap((b) => axes.flatMap((axis) => (['mid', 'lo', 'hi'] as const).map((part) => ({ axis, part, word, at: partOf(b, { axis, part, at: 0, word }) }))))
const middle = (axis: Mark['axis'], a: number, b: number): Mark => ({ axis, part: 'mid', at: (a + b) / 2, word: 'Middle' })

/** A prop, its row, a group of trays or a base in its unit; null when it is not there. `judge`: the new problems the unit as given brings. */
export function thingMover(u: SceneUnit, glass: GlassStyle, props: (PropSize & { id: number })[], hit: GroupHit, judge: (unit: SceneUnit) => string[]): Mover | null {
  const bases = u.bases ?? []
  const [base, tray, pl] = [bases[hit.base ?? -1], u.trays?.[hit.tray ?? -1], u.placements[hit.placement ?? -1]]
  const on = base ? { ...base, shelf: base.shelf ?? 0, board: 0 } : tray ? { ...tray, board: 0 } : pl
  const level = on && levelsOf(u, glass).find((l) => levelKey(l) === levelKey(on))
  if (!level) return null
  const surface = surfaceOf(level, glass)
  const here = (unit: SceneUnit, but = '') => footprints(unit, glass, props).filter((f) => f.surface === surface && f.owner !== but)

  let own: Box[]
  let others: ReturnType<typeof here>
  let look: Mover['look']
  let across = false
  let leftEnd = -Infinity // what the check does not see: packed trays past the left or the front end
  let frontEnd = Infinity
  if (base) {
    const name = baseName(bases, hit.base!)
    const from = fromLeftOf(u, glass, bases, hit.base!)
    own = here(u).filter((f) => f.owner === name)
    others = here(u, name)
    across = true
    look = ({ dx }) => {
      const next = bases.map((b, i) => (i === hit.base ? { ...b, fromLeftMm: from + dx } : b))
      return { ...u, bases: next, placements: propsAfterMove(u, glass, bases, next, u.placements) }
    }
  } else if (tray) {
    const start = { ...tray, ...nudgeTrays(u, glass, tray, 0, 0) } // packed from where it stands, as the arrows do
    const group = trayGroup(u, glass, start)
    if (!group) return null
    own = [group.box]
    others = here(u, `Trays ${hit.tray! + 1}`)
    across = !!tray.standing
    ;[leftEnd, frontEnd] = [-start.fromLeftMm!, start.fromFrontMm ?? Infinity]
    look = ({ dx, dz }) => (!dx && !dz ? u : { ...u, trays: u.trays!.map((t, i) => (i === hit.tray ? { ...t, fromLeftMm: start.fromLeftMm! + dx, fromFrontMm: start.fromFrontMm == null ? null : start.fromFrontMm - dz } : t)) })
  } else {
    const size = props.find((x) => x.id === pl!.propId)
    const pieces = piecesOf(pl!, [level], size)
    const moves = (i: number) => hit.piece === undefined || i === hit.piece
    const [l, w] = [size?.lengthMm ?? 0, size?.widthMm ?? 0]
    own = pieces.filter((_, i) => moves(i)).map((q) => boxOf([q], l, w)!)
    const rest = pieces.filter((_, i) => !moves(i))
    others = here({ ...u, placements: u.placements.flatMap((p) => (p !== pl ? [p] : rest.length ? [{ ...p, quantity: rest.length, positions: rest }] : [])) })
    look = ({ dx, dz }) => ({ ...u, placements: u.placements.map((p) => (p === pl ? { ...p, positions: pieces.flatMap((q, i) => (moves(i) ? shiftPieces([q], dx, dz) : [q])) } : p)) })
  }
  if (!own.length) return null
  const box: Box = { x0: Math.min(...own.map((b) => b.x0)), x1: Math.max(...own.map((b) => b.x1)), z0: Math.min(...own.map((b) => b.z0)), z1: Math.max(...own.map((b) => b.z1)) }
  const off = (b: Box) => Math.max(level.x0 - b.x0, b.x1 - level.x1, ...(across ? [] : [level.z0 - b.z0, b.z1 - level.z1]))
  // What it already overlaps does not hold it, so things that overlap can be pulled apart (tasks F.22, F.23).
  const inTheWay = own.map((b) => others.filter((o) => !overlap(b, o)))
  const openings = (base || tray) && !on.onBase ? nicheCells(u, glass) : []
  const inOpening = (b: Box) => openings.find((c) => b.x0 >= c.x0 - 1 && b.x1 <= c.x1 + 1) ?? level
  const seen = keep(look)
  /** Its boxes there: each prop, each tray as packed there, or the base. */
  const piecesAt = (s: Spot): Box[] => (tray ? here(seen(s)).filter((f) => f.owner === `Trays ${hit.tray! + 1}`) : own.map((b) => shifted(b, s)))
  const under = others.filter((o) => piecesAt({ dx: 0, dz: 0 }).some((b) => overlap(b, o)))
  const boxAt: Mover['boxAt'] = tray && ((s) => { const next = seen(s); return trayGroup(next, glass, next.trays![hit.tray!]!)?.box ?? shifted(box, s) })
  const things = others.filter((o) => o.kind !== 'board')
  const y = (z: number) => level.y + riseAt(level, z) + 3
  return {
    box, boxAt, across, look: seen,
    marks: [...(openings.length ? openings : [level]).map((o) => middle('x', o.x0, o.x1)), ...(across ? [] : [middle('z', level.z0, level.z1)]), ...marksOf(things, 'In line', across ? ['x'] : ['x', 'z'])],
    why: (s) => {
      if (s.dx < leftEnd || s.dz > frontEnd) return 'Off the edge'
      const now = piecesAt(s)
      if (tray ? now.some((b) => others.some((o) => !under.includes(o) && overlap(b, o))) : now.some((b, i) => inTheWay[i]!.some((o) => overlap(b, o)))) return 'Something is in the way'
      if (!tray && own.some((b, i) => off(now[i]!) > Math.max(1, off(b)))) return 'Off the edge' // trays pack anew on the way: the check knows
      const problems = judge(seen(s))
      return problems.length ? shortReason(problems) : null
    },
    near: (s) => {
      const b = boxAt?.(s) ?? shifted(box, s)
      const gap = (p: Box, o: Box) => [Math.max(0, o.x0 - p.x1, p.x0 - o.x1), Math.max(0, o.z0 - p.z1, p.z0 - o.z1)] as const
      const area = inOpening(b)
      const edge = Math.min(b.x0 - area.x0, area.x1 - b.x1, ...(across ? [] : [b.z0 - level.z0, level.z1 - b.z1]))
      const next = Math.min(...piecesAt(s).flatMap((p) => others.flatMap((o) => { const [x, z] = gap(p, o); return across ? (z > 0 ? [] : [x]) : [Math.hypot(x, z)] })))
      return next < edge ? { mm: Math.round(next), to: 'the next one' } : { mm: Math.max(0, Math.round(edge)), to: 'the edge' }
    },
    line: ({ axis, at }) => (axis === 'x' ? [[at, y(level.z0), level.z0], [at, y(level.z1), level.z1]] : [[level.x0, y(at), at], [level.x1, y(at), at]]),
  }
}

/** A whole unit: along its wall, or over the floor. Its frame is the unit's own on a wall, the plan for a free-standing one. */
export function unitMover(full: SceneShop, unitTypes: UnitTypeOption[], path: GroupHit['unit'], judge: (path: GroupHit['unit'], unit: SceneUnit) => string[]): Mover | null {
  const u = unitOf(full, path)
  if (!u) return null
  const [a, b] = path.match(/\d+/g)!.map(Number)
  const why = (next: SceneUnit) => {
    const problems = judge(path, next)
    return problems.length ? shortReason(problems) : null
  }
  if (path.startsWith('walls')) {
    const w = full.walls[a!]!
    const zero = u.fromLeftMm + u.widthMm / 2 // the unit's own middle
    const beside = w.units.filter((x) => x !== u)
    const row = beside.filter((x) => heightsOverlap(u, x))
    const stretches = freeStretches(w.lengthMm, [...w.openings.filter((o) => heightsOverlap(u, o)), ...row.map((x) => ({ fromLeftMm: x.fromLeftMm, widthMm: x.widthMm + x.pillarAfterMm }))]).filter((s) => s.end - s.start >= u.widthMm)
    const flat = (from: number, width: number): Box => ({ x0: from - zero, x1: from + width - zero, z0: 0, z1: 0 })
    const touch = (part: 'lo' | 'hi', at: number): Mark => ({ axis: 'x', part, at: at - zero, word: '' })
    const look = keep(({ dx }) => ({ ...u, fromLeftMm: u.fromLeftMm + dx }))
    const over = (from: number) => Math.max(0, from + u.widthMm - w.lengthMm)
    const runsInto = (from: number) => row.filter((x) => from < x.fromLeftMm + x.widthMm && x.fromLeftMm < from + u.widthMm)
    const under = runsInto(u.fromLeftMm) // what it stands on already does not hold it, anything else does
    return {
      box: { x0: -u.widthMm / 2, x1: u.widthMm / 2, z0: -u.depthMm / 2, z1: u.depthMm / 2 }, across: true, look,
      marks: [
        middle('x', -zero, w.lengthMm - zero),
        ...stretches.flatMap((s) => [touch('lo', s.start), touch('hi', s.end), ...(row.some((x) => x.fromLeftMm === s.end) ? [touch('hi', s.end - u.pillarAfterMm)] : []), middle('x', s.start - zero, s.end - zero)]),
        ...marksOf(beside.filter((x) => !row.includes(x)).map((x) => flat(x.fromLeftMm, x.widthMm)), 'In line', ['x']), // above or below it
      ],
      why: (s) => {
        const from = u.fromLeftMm + s.dx
        if (from < 0 || over(from) > over(u.fromLeftMm)) return 'Past the end of the wall'
        return runsInto(from).some((x) => !under.includes(x)) ? 'Another unit is there' : why(look(s))
      },
      near: (s) => {
        const from = u.fromLeftMm + s.dx
        const [left, right] = wallGaps(w.lengthMm, w.openings, w.units.map((x) => (x === u ? look(s) : x)), b!)
        const mm = Math.max(0, Math.min(left, right))
        return { mm, to: (mm === left && left === from) || (mm === right && from + u.widthMm + right === w.lengthMm) ? 'the end of the wall' : 'the next one' }
      },
      line: ({ at }) => [[at, 0, u.depthMm / 2], [at, w.heightMm, u.depthMm / 2]],
    }
  }
  const { layout, canPlace, touches, gaps } = planUnits(full.walls, full.freeUnits, unitTypes)
  const under = touches(a!) // what it stands on already does not hold it, anything else does
  const { bounds, closes } = tracePlan(full.walls)
  const around = (corners: { x: number; y: number }[]) => boxOf(corners.map((p) => ({ x: p.x, z: p.y })), 0, 0)!
  const others = [...layout.wall.flat(), ...layout.free.filter((_, i) => i !== a)].map(around)
  const at = ({ dx, dz }: Spot) => ({ xMm: u.xMm + dx, yMm: u.yMm + dz })
  const look = keep((s) => ({ ...u, ...at(s) }))
  return {
    box: around(layout.free[a!]!), across: false, look,
    marks: [...(closes ? [middle('x', bounds.minX, bounds.maxX), middle('z', bounds.minY, bounds.maxY)] : []), ...marksOf(others, 'In line', ['x', 'z'])],
    why: (s) => why(look(s)) ?? (touches(a!, at(s)).some((k) => !under.includes(k)) ? 'Another unit is there' : canPlace(a!, at(s)) ? null : 'Outside the shop'),
    near: (s) => {
      const { unit, wall } = gaps(a!, at(s))
      const mm = Math.min(unit, wall)
      return Number.isFinite(mm) ? { mm: Math.round(mm), to: unit < wall ? 'the next one' : 'the wall' } : null
    },
    line: ({ axis, at }) => (axis === 'x' ? [[at, 5, bounds.minY], [at, 5, bounds.maxY]] : [[bounds.minX, 5, at], [bounds.maxX, 5, at]]),
  }
}

/** The outer box of what a hit means, mm in the unit's frame, y from the floor; two for a row on both arms of an L counter, none when it is gone. */
export function boxesOf(u: SceneUnit, glass: GlassStyle, props: (PropSize & { id: number })[], hit: GroupHit): (Box & { y0: number; y1: number })[] {
  if (hit.base !== undefined) {
    const tiers = baseTiers(u, glass, u.bases ?? []).filter((t) => t.baseNo === hit.base! + 1)
    const [low, top] = [tiers[0], tiers.at(-1)]
    return low && top ? [{ ...boxOf([low], low.widthMm, low.depthMm)!, y0: low.bottom, y1: top.bottom + top.heightMm }] : []
  }
  if (hit.tray !== undefined) {
    const t = u.trays?.[hit.tray]
    const g = t && trayGroup(u, glass, t)
    return g ? [{ ...g.box, y0: g.level.y, y1: g.level.y + traySize(t).heightMm }] : []
  }
  if (hit.placement !== undefined) {
    const p = u.placements[hit.placement]
    const level = p && levelsOf(u, glass).find((l) => levelKey(l) === levelKey(p))
    if (!level) return []
    const size = props.find((x) => x.id === p.propId)
    const pieces = piecesOf(p, [level], size).filter((_, i) => hit.piece === undefined || i === hit.piece)
    return [false, true].flatMap((turned) => {
      const side = pieces.filter((q) => onArm2(level, q) === turned)
      const [l, w] = [size?.lengthMm ?? 0, size?.widthMm ?? 0]
      const box = boxOf(side, turned ? w : l, turned ? l : w)
      const ys = side.map((q) => level.y + riseAt(level, q.z))
      return box ? [{ ...box, y0: Math.min(...ys), y1: Math.max(...ys) + (size?.heightMm ?? 0) }] : []
    })
  }
  const y0 = u.fromFloorMm ?? 0
  return [{ ...boxOf([{ x: 0, z: 0 }], u.widthMm, u.depthMm)!, y0, y1: y0 + u.heightMm }]
}

export type Way = 'left' | 'right' | 'away' | 'near'
/** One arrow step as the person sees it: `right` is the screen's right on the floor (world); with `across` only left and right count. */
export function screenStep(way: Way, right: { x: number; z: number }, rotationY: number, across: boolean): Spot {
  const [c, s] = [Math.cos(rotationY), Math.sin(rotationY)]
  const [x, z] = [right.x * c - right.z * s, right.x * s + right.z * c] // in the thing's own frame, as toUnitMm
  const [rx, rz] = across || Math.abs(x) >= Math.abs(z) ? [x < 0 ? -1 : 1, 0] : [0, z < 0 ? -1 : 1]
  const [ax, az] = [rz, -rx] // away from the person: a quarter turn from right
  const [dx, dz] = way === 'left' ? [-rx, -rz] : way === 'right' ? [rx, rz] : way === 'away' ? [ax, az] : [-ax, -az]
  return { dx: dx * STEP_MM || 0, dz: dz * STEP_MM || 0 } // || 0: no -0
}
