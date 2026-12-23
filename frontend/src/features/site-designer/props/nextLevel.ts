// Task F.37 (owner, 23 Dec 2026): Up and Down for a base, tray group, prop or prop row tapped in 3D: to the next deck or shelf that
// fits, with the rules that are already there (baseOnShelf, trayOnLevel, the props' own fit). Plain functions so they can be tested.
import type { GlassStyle } from '../../design-library/designLibraryApi'
import { basesNotAllowed, baseGrounds, type SceneBase } from '../scene/bases'
import type { GroupHit } from '../scene/drag'
import { nicheCells, type SceneUnitShape } from '../scene/geometry'
import { baseOnShelf, footprints, freeStretches, newIssues, overlap, surfaceOf, trayOnLevel, type Footprint } from '../scene/overlaps'
import { levelOfTray, trayLevels, trayNotAllowed, traySize, type SceneTray } from '../scene/trays'
import { addPiece, boxOf, fitWarnings, levelKey, levelsOf, onArm2, piecesOf, removePiece, shiftPieces, type Level, type PiecePosition, type Placement, type PropSize } from './props'

type Unit = SceneUnitShape & { bases?: SceneBase[]; trays?: SceneTray[]; placements: Placement[] }
type Props = (PropSize & { id: number })[]

export interface LevelMove {
  bases?: SceneBase[]
  trays?: SceneTray[]
  placements?: Placement[]
  /** The same thing where it is in the lists now. */
  hit: GroupHit
  level: Level
  /** Why nearer levels were passed over: "It is too tall for Shelf 1." */
  passed: string
}

/**
 * The decks and shelves (a Dikko board's rows for props) the tapped thing may stand on, lowest first, and its height now. Base tops
 * and boards are never a next level; a thing on a board counts as standing at the deck. Null = it has no Up and Down (a sub-base).
 */
export function levelsFor(u: Unit, glass: GlassStyle, hit: GroupHit): { at: number; to: Level[] } | null {
  const own = levelsOf(u, glass).filter((l) => !l.onBase && !l.board)
  if (hit.base !== undefined) {
    const b = u.bases?.[hit.base]
    const grounds = baseGrounds(u, glass)
    const now = b && !b.onBase && grounds.find((l) => l.shelf === (b.shelf ?? 0))
    return now ? sorted(now.y, grounds.filter((l) => l.shelf || !basesNotAllowed(u))) : null
  }
  if (hit.tray !== undefined) {
    const t = u.trays?.[hit.tray]
    const now = t && levelOfTray(trayLevels(u, glass), t)
    return now ? sorted(now.y, own.filter((l) => !l.hang && !trayNotAllowed(u, l.shelf))) : null
  }
  const p = hit.placement !== undefined ? u.placements[hit.placement] : undefined
  const now = p && levelsOf(u, glass).find((l) => levelKey(l) === levelKey(p))
  return now ? sorted(now.board ? own[0]!.y : now.y, own) : null
}
const sorted = (at: number, to: Level[]) => ({ at, to: to.sort((a, b) => a.y - b.y) })
const further = (l: Level, at: number, way: number) => (l.y - at) * way > 0.5

/** True when there is another level above or below for it (the buttons show). */
export const hasOtherLevel = (u: Unit, glass: GlassStyle, hit: GroupHit) => {
  const on = levelsFor(u, glass, hit)
  return !!on?.to.some((l) => further(l, on.at, 1) || further(l, on.at, -1))
}

/** Moves the thing one level up (1) or down (-1), past levels where it does not fit; `why` when there is none. Nothing else moves or goes. */
export function nextLevel(u: Unit, glass: GlassStyle, props: Props, hit: GroupHit, way: 1 | -1): LevelMove | { why: string } | null {
  const on = levelsFor(u, glass, hit)
  if (!on) return null
  const ahead = on.to.filter((l) => further(l, on.at, way))
  if (way < 0) ahead.reverse()
  const notDeck = way < 0 && (hit.base !== undefined ? basesNotAllowed(u) : hit.tray !== undefined ? trayNotAllowed(u, 0) : null)
  const passed: string[] = []
  for (const level of ahead) {
    const to = hit.base !== undefined ? baseTo(u, glass, props, hit, level) : hit.tray !== undefined ? trayTo(u, glass, props, hit, level) : propsTo(u, glass, props, hit, level)
    if (typeof to !== 'string') return { ...to, level, passed: passed.join(' ') }
    passed.push(to === TALL ? `It is too tall for ${level.label}.` : `${level.label} has no room.`)
  }
  return { why: [...passed, notDeck].filter(Boolean).join(' ') || `There is no ${way > 0 ? 'higher' : 'lower'} level for it.` }
}

type Moved = Omit<LevelMove, 'level' | 'passed'>
const [TALL, FULL] = ['tall', 'full'] as const
type No = typeof TALL | typeof FULL

function baseTo(u: Unit, glass: GlassStyle, props: Props, hit: GroupHit, level: Level): Moved | No {
  const { bases, placements, problems } = baseOnShelf(u, glass, props, hit.base!, level.shelf)
  if (problems.length) return problems.some((p) => /\btall\b/i.test(p)) ? TALL : FULL
  return { bases, placements, hit }
}

function trayTo(u: Unit, glass: GlassStyle, props: Props, hit: GroupHit, level: Level): Moved | No {
  const t = u.trays![hit.tray!]!
  if (traySize(t).heightMm > level.clear) return TALL
  const to = { ...t, shelf: level.shelf, onBase: 0, ...trayOnLevel(u, glass, props, hit.tray!, level) }
  const trays = u.trays!.map((x, i) => (i === hit.tray ? to : x))
  return newIssues(u, { ...u, trays }, glass, props).length ? FULL : { trays, hit }
}

/** What stands on a level besides `placements` left out of `u`, and whether props of this size can stand there clear of it. */
export function roomFor(u: Unit, glass: GlassStyle, props: Props, level: Level, size: PropSize) {
  const boxes = footprints(u, glass, props).filter((f) => f.surface === surfaceOf(level, glass))
  const cells = nicheCells(u, glass)
  const [l, w] = [size.lengthMm || 1, size.widthMm || 1]
  const boxAt = (q: PiecePosition) => {
    const [a, b] = onArm2(level, q) ? [w, l] : [l, w] // task D.17: turned on an L's arm 2
    return { x0: q.x - a / 2, x1: q.x + a / 2, z0: q.z - b / 2, z1: q.z + b / 2 }
  }
  const crosses = (q: PiecePosition) => cells.length > 0 && !cells.some((c) => q.x - l / 2 >= c.x0 - 1 && q.x + l / 2 <= c.x1 + 1)
  const free = (pieces: PiecePosition[]) => pieces.every((q) => {
    const [f, a] = [boxAt(q), onArm2(level, q) ? level.arm2! : level]
    return f.x0 >= a.x0 - 1 && f.x1 <= a.x1 + 1 && f.z0 >= a.z0 - 1 && f.z1 <= a.z1 + 1 && !boxes.some((o) => overlap(o, f))
  })
  return { boxes, cells, boxAt, crosses, free }
}

/** One prop, or the whole row: where it stands now when that is free there, else the nearest free place. Props already there all stay. */
export function propsTo(u: Unit, glass: GlassStyle, props: Props, hit: GroupHit, level: Level): Moved | No {
  const at = hit.placement!
  const p = u.placements[at]!
  const prop = props.find((x) => x.id === p.propId)
  const levels = levelsOf(u, glass)
  const pieces = piecesOf(p, levels, prop)
  if (!prop || !pieces.length) return FULL
  if ((prop.heightMm ?? 0) > level.clear) return TALL
  const size = { lengthMm: prop.lengthMm || 1, widthMm: prop.widthMm || 1 }
  const joins = u.placements.some((x) => levelKey(x) === levelKey(level) && x.propId === p.propId && x.bodyColourId === p.bodyColourId && x.metalColourId === p.metalColourId)
  // One prop leaves its row and joins the same props there; the only one of its row just moves, unless it can join them.
  const alone = hit.piece !== undefined && (pieces.length > 1 || joins) ? pieces[hit.piece] : undefined
  const left = alone ? removePiece(u.placements, levels, props, { placement: at, piece: hit.piece! }) : u.placements.filter((_, i) => i !== at)
  const room = roomFor({ ...u, placements: left }, glass, props, level, prop)
  const through = (alone ? [alone] : pieces).some(room.crosses) // one that already stands across a niche divider may
  const ok = (list: PiecePosition[]) => room.free(list) && (through || !list.some(room.crosses))

  if (alone) {
    const spot = nearest(level, room, alone, size, (q) => ok([q]))
    if (!spot) return FULL
    const placements = addPiece(left, levels, props, level, spot, p)
    const placement = placements.findIndex((x, i) => x !== left[i])
    return { placements, hit: { ...hit, placement, piece: placements[placement]!.quantity - 1 } }
  }

  const stepped = (level.slope?.steps ?? 0) > 1
  const to: Placement = { ...p, shelf: level.shelf, board: 0, onBase: level.onBase ?? 0 }
  const even = (marginLeftMm: number | null, marginRightMm: number | null): Placement => ({ ...to, positions: null, marginLeftMm, marginRightMm })
  /** As it stands now (a Dikko row: pressed to the back, in one line). */
  const kept = () => {
    if (!p.positions) return to
    if (stepped) return null
    if (!level.hang) return to
    const positions = pieces.map((q) => ({ x: q.x, z: Math.round(level.z0 + size.widthMm / 2) }))
    const apart = positions.every((a, i) => positions.slice(i + 1).every((b) => Math.abs(a.x - b.x) >= size.lengthMm - 1))
    return apart ? { ...to, positions } : null
  }
  /** Moved as one block, beside, in front of or behind what is there. */
  const shifted = () => {
    if (stepped || level.hang) return null
    const b = boxOf(pieces, size.lengthMm, size.widthMm)!
    const c = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }
    const block = (q: PiecePosition) => shiftPieces(pieces, q.x - c.x, q.z - c.z)
    const spot = nearest(level, room, c, { lengthMm: b.x1 - b.x0, widthMm: b.z1 - b.z0 }, (q) => ok(block(q)))
    return spot && { ...to, positions: block(spot) }
  }
  /** Spread evenly over the widest free stretch. */
  const beside = () => {
    const [a, b] = freeStretches(room.boxes, level.x0, level.x1).sort((q, r) => r[1] - r[0] - (q[1] - q[0]))[0] ?? [0, 0]
    return room.boxes.length && !level.arm2 && b > a ? even(Math.max(0, Math.round(a - level.x0)), Math.max(0, Math.round(level.x1 - b))) : null
  }
  for (const way of p.positions ? [kept, shifted, beside, () => even(null, null)] : [kept, beside, shifted, () => even(null, null)]) {
    const next = way()
    if (next && !fitWarnings(next, levels, prop).length && ok(piecesOf(next, levels, prop))) return { placements: u.placements.map((x, i) => (i === at ? next : x)), hit }
  }
  return FULL
}

/** The free place nearest to `from` for a box this size: where it is, or against an edge, a niche opening or what stands there. */
function nearest(level: Level, { boxes, cells }: { boxes: Footprint[]; cells: { x0: number; x1: number }[] }, from: PiecePosition, size: { lengthMm: number; widthMm: number }, ok: (q: PiecePosition) => boolean): PiecePosition | null {
  const within = (list: number[], lo: number, hi: number) => (hi < lo - 1 ? [] : [...new Set([...list, lo, hi].map((v) => Math.round(Math.min(Math.max(hi, lo), Math.max(lo, v)))))])
  const steps = level.slope && level.slope.steps > 1 ? level.slope.steps : 0
  const areas = [{ a: level as { x0: number; x1: number; z0: number; z1: number }, l: size.lengthMm, w: size.widthMm }, ...(level.arm2 ? [{ a: level.arm2, l: size.widthMm, w: size.lengthMm }] : [])]
  const spots = areas.flatMap(({ a, l, w }) => {
    const xs = within([from.x, ...boxes.flatMap((b) => [b.x0 - l / 2, b.x1 + l / 2]), ...cells.flatMap((c) => [(c.x0 + c.x1) / 2, c.x0 + l / 2, c.x1 - l / 2])], a.x0 + l / 2, a.x1 - l / 2)
    const deep = (a.z1 - a.z0) / Math.max(1, steps)
    const zs = level.hang ? (w <= a.z1 - a.z0 ? [Math.round(a.z0 + w / 2)] : [])
      : steps ? (w <= deep ? Array.from({ length: steps }, (_, i) => Math.round(a.z1 - (i + 0.5) * deep)) : []) // in the middle of a step
        : within([from.z, ...boxes.flatMap((b) => [b.z0 - w / 2, b.z1 + w / 2])], a.z0 + w / 2, a.z1 - w / 2)
    return xs.flatMap((x) => zs.map((z) => ({ x, z })))
  })
  const far = (q: PiecePosition) => Math.hypot(q.x - from.x, q.z - from.z)
  return spots.sort((a, b) => far(a) - far(b)).find(ok) ?? null
}
