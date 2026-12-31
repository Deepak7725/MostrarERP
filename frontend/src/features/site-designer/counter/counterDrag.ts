import { addPiece, levelKey, levelsOf, piecesOf, removePiece, type Level, type PiecePosition } from '../props/props'
import type { GroupDrag, GroupHit } from '../scene/drag'
import { startMove, startTurn, thingMover, type Move, type TurnMove } from '../scene/landing'
import type { SceneUnit } from '../scene/look'
import { footprints, overlap, surfaceOf, turnedBox } from '../scene/overlaps'
import { turnAbout, wholeTurn } from '../scene/geometry'
import { trayGroup } from '../scene/trays'
import type { UnitValues } from '../siteDesignSchema'
import { freeSpot, isPlain, judging, levelOfHit, MOVE_FIRST, nearest, noRoom, pieceAt, toShelf, turnBlock, written } from './arrange'
import { groundShelf, groundsOf, problems, sceneOf, type Env } from './shelves'

// Task K.2a: a prop or tray dragged with its middle over a base stands on that base; dragged off it, on the shelf. The drag of the
// scene only moves things along the level they stand on; this takes over while the finger is over another one.

export interface Crossing {
  /** The counter after it, and the thing there. */
  unit: UnitValues
  hit: GroupHit
  to: Level
  /** The middle of the thing there. */
  spot: PiecePosition
  /** The counter for the see-through copy: the thing keeps its number. */
  look: SceneUnit
}

const middleOf = (u: UnitValues, env: Env, hit: GroupHit): PiecePosition | null => {
  if (hit.tray !== undefined) {
    const t = u.trays[hit.tray]
    const group = t && !t.standing ? trayGroup(sceneOf(u), env.glass, t) : null
    return group && { x: (group.box.x0 + group.box.x1) / 2, z: (group.box.z0 + group.box.z1) / 2 }
  }
  return hit.placement !== undefined && hit.piece !== undefined ? (pieceAt(u, env, hit.placement, hit.piece) ?? null) : null
}

/** The thing with its middle at `at`, when that is over another level than its own; null = it is not. Near the middle of a base (`magnet` mm) it goes to the middle. */
export function crossing(u: UnitValues, env: Env, hit: GroupHit, at: PiecePosition, magnet = 0): Crossing | { why: string } | null {
  const { glass, props } = env
  const scene = sceneOf(u)
  const [tray, prop] = [u.trays[hit.tray ?? -1], u.placements[hit.placement ?? -1]]
  const own = tray ? { ...tray, board: 0 } : prop
  if (!own) return null
  const all = levelsOf(scene, glass)
  const here = all.filter((l) => l.board === 0 && groundShelf(l, u.bases) === groundShelf(own, u.bases) && isPlain(u, l, env))
  const over = (l: Level) => { const p = l.turned ? turnAbout(l.turned, at.x, at.z, true) : at; return p.x > l.x0 && p.x < l.x1 && p.z > l.z0 && p.z < l.z1 }
  const to = here.filter((l) => l.onBase && over(l)).sort((a, b) => b.y - a.y)[0] ?? here.find((l) => !l.onBase)
  if (!to || levelKey(to) === levelKey(own)) return null
  const size = tray ? trayGroup(scene, glass, tray)?.box : undefined
  const kind = props.find((p) => p.id === prop?.propId)
  const pose = tray ? tray.positions?.[0] : pieceAt(u, env, hit.placement!, hit.piece!)
  const [w, d, h] = tray ? [size!.x1 - size!.x0, size!.z1 - size!.z0, tray.heightMm] : [kind?.lengthMm ?? 0, kind?.widthMm ?? 0, (kind?.heightMm ?? 0) + (pose?.raiseMm ?? 0)]
  const full = noRoom(to, w, d, h)
  if (!full.startsWith('No room')) return { why: full.split(':')[0]! }
  const near = (v: number, lo: number, hi: number, half: number) => {
    const inside = Math.min(hi - half, Math.max(lo + half, v))
    return Math.abs(inside - (lo + hi) / 2) <= magnet ? (lo + hi) / 2 : inside
  }
  // On a turned base it stands along with the base; else it keeps its own turn, and its step (task K.3).
  const on = to.turned ? turnAbout(to.turned, at.x, at.z, true) : at
  const flat = { x: near(on.x, to.x0, to.x1, w / 2), z: near(on.z, to.z0, to.z1, d / 2) }
  const put = to.turned ? turnAbout(to.turned, flat.x, flat.z) : flat
  const [turn, raiseMm] = [to.turned ? wholeTurn(to.turned.degrees) : (pose?.turn ?? 0), pose?.raiseMm ?? 0]
  const by = { ...(turn ? { turn } : {}), ...(raiseMm ? { raiseMm } : {}) }
  const wanted: PiecePosition = { x: Math.round(put.x), z: Math.round(put.z), ...by }
  const without = tray ? { ...u, trays: u.trays.filter((t) => t !== tray) } : { ...u, placements: removePiece(u.placements, all, props, { placement: hit.placement!, piece: hit.piece! }) }
  const taken = footprints(sceneOf(without), glass, props).filter((f) => f.surface === surfaceOf(to, glass))
  const box = turnedBox(wanted.x, wanted.z, w, d, tray ? 0 : turn)
  const free = taken.some((f) => overlap(f, box)) ? freeSpot(without, env, to, w, d, wanted) : wanted
  const spot = free && { ...by, ...free }
  if (!spot) return { why: full }
  const [shelf, onBase] = [to.shelf, to.onBase ?? 0]
  if (tray) {
    const unit = { ...u, trays: u.trays.map((t) => (t === tray ? { ...t, shelf, onBase, positions: by.turn || by.raiseMm ? [spot] : null, fromLeftMm: Math.max(0, Math.round(spot.x - w / 2 - to.x0)), fromFrontMm: Math.max(0, Math.round(to.z1 - spot.z - d / 2)) } : t)) }
    return problems(u, unit, env).length ? { why: 'It does not fit here' } : { unit, hit, to, spot, look: sceneOf(unit) }
  }
  const unit = { ...u, placements: addPiece(without.placements, all, props, to, spot, prop!) }
  if (problems(u, unit, env).length) return { why: 'It does not fit here' }
  return {
    unit, hit: nearest(unit, env, prop!, levelKey(to), spot) ?? hit, to, spot,
    look: { ...scene, placements: scene.placements.map((p, i) => (i === hit.placement ? { ...p, shelf, onBase, board: 0, positions: piecesOf(p, all, kind).map(() => spot) } : p)) },
  }
}

/** While something was held, an Undo or another change came between: writing it would take that back. */
const CHANGED = 'The counter has changed since.'

/** What the drag tells the editor. */
export interface DragTo {
  /** Writes the counter, once; `hit` = the thing after it. */
  apply: (unit: UnitValues, hit: GroupHit) => void
  /** With Undo. */
  tell: (title: string, description?: string) => void
  /** It stayed, and why; at a niche's curve with a way to put it right. */
  stayed: (hit: GroupHit, why: string) => void
  nameOf: (hit: GroupHit, unit: UnitValues) => string
  levelName: (shelf: number) => string
  baseName: (index: number) => string
}

/** Moving what stands on the counter: along its level, to the front and back, on and off bases, and to another shelf, row or box. It writes everything the 3D changed, so a base takes its trays along too (task K.3). */
export function counterDrag(now: () => UnitValues, env: Env, { apply, tell, stayed, nameOf, levelName, baseName }: DragTo): GroupDrag {
  const mover = (u: UnitValues, hit: GroupHit) => {
    const l = levelOfHit(u, env, hit)
    return l && !(l.arm2 && hit.placement !== undefined) ? thingMover(sceneOf(u), env.glass, env.props, hit, judging(u, env)) : null
  }
  const changed = (hit: GroupHit) => stayed(hit, CHANGED)
  const land = (to: Crossing, hit: GroupHit) => {
    const name = nameOf(hit, now())
    apply(to.unit, to.hit)
    tell(`${name} put on ${to.to.onBase ? baseName(to.to.onBase - 1) : levelName(to.to.shelf)}`)
  }
  return {
    canDrag: (hit) => !!levelOfHit(now(), env, hit) && !(hit.placement !== undefined && !env.props.find((p) => p.id === now().placements[hit.placement!]?.propId)?.lengthMm),
    onRemove: () => undefined, // the card does that, with its own Undo
    onLevel: (hit, way, follow) => {
      const u = now()
      const levels = groundsOf(u, env)
      const at = levels.find((l) => l.shelf === (hit.base !== undefined ? groundShelf({ onBase: hit.base + 1 }, u.bases) : groundShelf(u.trays[hit.tray ?? -1] ?? u.placements[hit.placement ?? -1] ?? {}, u.bases)))
      if (!at) return
      const ahead = levels.filter((l) => (l.y - at.y) * way > 0.5).sort((a, b) => (a.y - b.y) * way)
      const why: string[] = []
      for (const l of ahead) {
        const next = toShelf(u, env, hit, l.shelf)
        if (next.unit && next.hit) {
          const name = nameOf(hit, u)
          apply(next.unit, next.hit)
          tell(`${name} moved to ${levelName(l.shelf)}`, why.join(' ') || undefined)
          return follow(next.hit, hit)
        }
        why.push(`${levelName(l.shelf)}: ${next.why ?? 'No room left'}.`)
      }
      stayed(hit, why.join(' ') || `There is no ${way > 0 ? 'higher' : 'lower'} place for it.`)
    },
    begin: (hit) => {
      const u = now()
      const m = mover(u, hit)
      if (!m) return null
      const move = startMove(m, (at, refused) => {
        if (!at.dx && !at.dz) return void (refused && stayed(hit, `${refused}.`))
        if (now() !== u) return changed(hit)
        const name = nameOf(hit, u)
        apply(written(u, m.look(at)), hit)
        tell(`${name} moved`, refused ? 'Stopped at the last spot that fits.' : undefined)
      })
      const from = middleOf(u, env, hit)
      if (!from) return move
      const known = new Map<string, ReturnType<typeof crossing>>()
      const cross = (dx: number, dz: number, magnet = 0) => {
        const key = `${dx},${dz},${magnet}`
        if (!known.has(key)) known.set(key, crossing(u, env, hit, { x: from.x + dx, z: from.z + dz }, magnet))
        return known.get(key)!
      }
      let over: Crossing | null = null
      return {
        to: (dx, dz, magnet) => {
          const c = cross(dx, dz, magnet)
          over = c && 'unit' in c ? c : null
          if (over) {
            const spot = { dx: over.spot.x - from.x, dz: over.spot.z - from.z }
            return { ...spot, why: null, good: spot, guides: [], near: null }
          }
          const same = move.to(dx, dz, magnet)
          return c && 'why' in c && same.why ? { ...same, why: c.why } : same
        },
        by: (dx, dz) => {
          over = null
          return move.by(dx, dz)
        },
        look: (s) => {
          const c = cross(s.dx, s.dz)
          return c && 'look' in c ? c.look : move.look(s)
        },
        end: () => (!over ? move.end() : now() !== u ? changed(hit) : land(over, hit)),
      } satisfies Move
    },
  }
}

/** The same inside a component, where what it calls may read refs. */
export const useCounterDrag = counterDrag

/** Task K.3: the ring round the chosen thing, dragged; written once, when let go. */
export function counterTurn(now: () => UnitValues, env: Env, hit: GroupHit, { apply, stayed }: Pick<DragTo, 'apply' | 'stayed'>): TurnMove | null {
  const u = now()
  const scene = sceneOf(u)
  const [issues, block] = [judging(u, env), turnBlock(u, env, hit)]
  let blocked: string | null = null
  const judge = (next: SceneUnit) => {
    blocked = block(next)
    return blocked ? ['They overlap.'] : issues(next)
  }
  return startTurn(scene, env.glass, env.props, hit, judge, (next, _, refused) => {
    if (next !== scene && now() !== u) return stayed(hit, CHANGED)
    if (next !== scene) apply(written(u, next), hit)
    if (refused) stayed(hit, `${blocked ?? `${refused}.`} ${MOVE_FIRST}`)
  })
}
