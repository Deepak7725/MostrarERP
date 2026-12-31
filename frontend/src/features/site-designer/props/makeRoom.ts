import type { GlassStyle } from '../../design-library/designLibraryApi'
import { count } from '../../../shared/lib/count'
import { baseName, fromLeftOf, numbersAfterRemoving, propsAfterMove, propsRenumbered, shelfOf, subBaseAt, traysRenumbered, withoutBase, withSubBase, type SceneBase } from '../scene/bases'
import type { SceneUnitShape } from '../scene/geometry'
import { footprints, freePlaces, newBaseAt, newIssues, overlap, surfaceOf, trayOnLevel } from '../scene/overlaps'
import type { SceneTray } from '../scene/trays'
import { propsTo } from './nextLevel'
import { levelKey, levelsOf, maxFit, piecesOf, type Level, type Placement, type PropSize } from './props'

type Unit = SceneUnitShape & { bases?: SceneBase[]; trays?: SceneTray[]; placements?: Placement[] }
type Props = (PropSize & { id: number })[]
const MAX_ROWS = 120 // rows of props in a unit, as siteDesignSchema and the server check

export interface Room {
  /** Where the new base goes. */
  shelf: number
  fromLeftMm: number | null
  /** From left of each base already there (a spread one is held where it stands when the new base would shift it). */
  fromLeft: (number | null)[]
  /** The unit's props after it, renumbered for a new sub-base. */
  placements: Placement[]
  /** Props that now stand on the new base, and props that came off. */
  up: number
  off: number
}

/**
 * Task F.41: room for a new base on the first of `grounds` (shelves, 0 = the deck), or for a sub-base on base `parent` (1…). A free
 * place first, where nothing moves; else where it fits beside bases and trays: only the props under it go on top of it, as many as
 * fit. Null = no room.
 */
export function makeRoom(u: Unit, glass: GlassStyle, props: Props, b: SceneBase, grounds: number[], parent = 0): Room | null {
  const bases = u.bases ?? []
  const at = parent ? subBaseAt(bases, parent) : bases.length
  const to = (no: number) => (no > at ? no + 1 : no) // a sub-base goes in after its base: later bases get the next number

  const tryAt = (shelf: number, fromLeftMm: number | null, hold: boolean): Room | null => {
    const held = hold ? bases.map((x, i) => (x.fromLeftMm == null && x.onBase === parent && (parent || shelfOf(bases, i) === shelf) ? { ...x, fromLeftMm: fromLeftOf(u, glass, bases, i) } : x)) : bases
    const base = { ...b, onBase: parent, shelf, fromLeftMm }
    const next: Unit = { ...u, bases: parent ? withSubBase(held, parent, base) : [...held, base], trays: traysRenumbered(u.trays ?? [], to), placements: propsRenumbered(u.placements ?? [], to) }
    // Props moved by hand keep their spot on a spread base that shifts for the new one.
    const lifted = hold ? lift(next, glass, props, at) : { placements: parent ? next.placements! : propsAfterMove(u, glass, bases, next.bases!, next.placements!), up: 0, off: 0 }
    if (lifted.placements.length > Math.max(MAX_ROWS, (u.placements ?? []).length)) return null // Save would refuse it
    if (newIssues(u, { ...next, placements: lifted.placements }, glass, props, to).length) return null
    return { shelf, fromLeftMm, fromLeft: held.map((x) => x.fromLeftMm ?? null), ...lifted }
  }

  const now = parent ? { shelf: 0, fromLeftMm: null } : newBaseAt(u, glass, props, b, grounds)
  const asBefore = tryAt(now.shelf, now.fromLeftMm, false)
  if (asBefore) return asBefore
  const levels = levelsOf(u, glass)
  for (const list of [u.placements ?? [], null]) { // beside the props, then as if none stood on that level
    for (const shelf of parent ? [0] : grounds) {
      const ground = levels.find((l) => levelKey(l) === levelKey({ shelf, board: 0, onBase: parent }))
      if (!ground) continue
      const onGround = (p: Placement) => levels.some((l) => levelKey(l) === levelKey(p) && surfaceOf(l, glass) === surfaceOf(ground, glass))
      const placements = list ?? (u.placements ?? []).filter((p) => !onGround(p))
      const alone = !list && !bases.some((x, i) => x.onBase === parent && (parent || shelfOf(bases, i) === shelf))
      for (const fromLeftMm of [...(alone ? [null] : []), ...freePlaces({ ...u, placements }, glass, props, ground, b.widthMm, b.depthMm)]) {
        const room = tryAt(shelf, fromLeftMm, true)
        if (room) return room
      }
    }
  }
  return null
}

/** The props under base `index` (0…) put on its top, as many as fit; the rest of a row stays where it stands. */
function lift(u: Unit, glass: GlassStyle, props: Props, index: number): Pick<Room, 'placements' | 'up' | 'off'> {
  const levels = levelsOf(u, glass)
  const top = levels.find((l) => l.onBase === index + 1)
  const foot = footprints({ ...u, placements: [] }, glass, props).find((f) => f.owner === baseName(u.bases!, index))
  if (!top || !foot) return { placements: u.placements ?? [], up: 0, off: 0 }
  const under: { p: Placement; n: number }[] = []
  const stay = (u.placements ?? []).flatMap((p) => {
    const boxes = footprints({ ...u, placements: [p] }, glass, props).filter((f) => f.kind === 'prop')
    const hit = boxes.map((f) => f.surface === foot.surface && overlap(f, foot))
    const n = hit.filter(Boolean).length
    if (!n) return [p]
    const rest = piecesOf(p, levels, props.find((x) => x.id === p.propId)).filter((_, i) => !hit[i])
    // Only a row that goes up whole keeps its id: two rows with one id would be saved as one, and props lost.
    under.push({ p: rest.length ? { ...p, id: null } : p, n })
    return rest.length ? [{ ...p, quantity: rest.length, positions: rest }] : []
  })
  const onTop = rowsOnTop(top, under, props)
  const up = onTop.reduce((s, p) => s + p.quantity, 0)
  return { placements: [...stay, ...onTop], up, off: under.reduce((s, x) => s + x.n, 0) - up }
}

/** Rows side by side on a base top, each spread evenly in its own part of it (as margins). */
function rowsOnTop(top: Level, rows: { p: Placement; n: number }[], props: Props): Placement[] {
  let free = top.x1 - top.x0
  const fit = rows.flatMap(({ p, n }) => {
    const size = props.find((x) => x.id === p.propId)!
    const length = size.lengthMm!
    const deep = maxFit({ ...top, x1: top.x0 + length }, size) // one column, front to back; 0 = too tall or too deep
    const columns = deep ? Math.min(Math.ceil(n / deep), Math.floor(free / length)) : 0
    free -= columns * length
    return columns ? [{ p, quantity: Math.min(n, columns * deep), width: columns * length }] : []
  })
  let x = 0
  return fit.map(({ p, quantity, width }) => {
    const left = x
    x += width + free / fit.length
    const margins = fit.length > 1 ? { marginLeftMm: Math.floor(left), marginRightMm: Math.max(0, Math.floor(top.x1 - top.x0 - x)) } : { marginLeftMm: null, marginRightMm: null }
    return { ...p, shelf: 0, board: 0, onBase: top.onBase, quantity, positions: null, gapMm: null, ...margins }
  })
}

/**
 * Task F.41: base `k` (0…) and its sub-bases gone. What stood on a sub-base goes to its base's top, else like the rest to the deck or
 * shelf `ground`: beside what is there, as many as fit. `off` = props and trays that came off.
 */
export function clearBase(u: Unit, glass: GlassStyle, props: Props, k: number, ground: number) {
  const bases = u.bases ?? []
  const [trays, placements] = [u.trays ?? [], u.placements ?? []]
  const [gone, to] = [bases[k]!, numbersAfterRemoving(bases, k)]
  if (!gone.onBase) { // all of it spread over the level, when that fits
    const spread = { ...u, bases: withoutBase(bases, k), trays: traysRenumbered(trays, to, ground), placements: propsRenumbered(placements, to, ground) }
    if (!newIssues(u, spread, glass, props, to).length) return { bases: spread.bases, trays: spread.trays, placements: spread.placements, props: 0, trayCount: 0 }
  }
  // The bases that stay are held where they stand, so they do not slide into the props beside them.
  const held = bases.map((x, i) => (x.fromLeftMm == null && x.onBase === gone.onBase && (gone.onBase || shelfOf(bases, i) === shelfOf(bases, k)) ? { ...x, fromLeftMm: fromLeftOf(u, glass, bases, i) } : x))
  const lost = (x: { onBase?: number }) => !!x.onBase && !to(x.onBase)
  let now = { ...u, bases: withoutBase(held, k), trays: traysRenumbered(trays.filter((t) => !lost(t)), to), placements: propsRenumbered(placements.filter((p) => !lost(p)), to) }
  const levels = levelsOf(now, glass)
  const goals = [...(gone.onBase ? [{ shelf: 0, onBase: to(gone.onBase) }] : []), { shelf: ground, onBase: 0 }]
    .flatMap((g) => levels.find((l) => levelKey(l) === levelKey({ ...g, board: 0 })) ?? [])
  /** The largest number of them that a level takes. */
  const most = <T,>(n: number, at: (count: number, level: Level) => T | null): T | null => {
    for (let count = n; count > 0; count--) for (const level of goals) { const done = at(count, level); if (done) return done }
    return null
  }
  let [up, trayCount] = [0, 0] // still on, below
  for (const t of trays.filter(lost)) {
    const next = most(t.count, (count, level) => {
      const down = { ...t, count, shelf: level.shelf, onBase: level.onBase ?? 0, fromLeftMm: null, fromFrontMm: null }
      const list = [...now.trays, down]
      const there = { ...now, trays: [...now.trays, { ...down, ...trayOnLevel({ ...now, trays: list }, glass, props, now.trays.length, level) }] }
      return newIssues(now, there, glass, props).length ? null : { there, count }
    })
    if (next) { now = next.there; trayCount += next.count }
  }
  for (const p of placements.filter(lost)) {
    const next = most(p.quantity, (quantity, level) => {
      const down: Placement = { ...p, quantity, shelf: level.shelf, board: 0, onBase: level.onBase ?? 0, positions: null, gapMm: null, marginLeftMm: null, marginRightMm: null }
      const moved = propsTo({ ...now, placements: [...now.placements, down] }, glass, props, { unit: 'freeUnits.0', placement: now.placements.length, rotationY: 0 }, level)
      if (typeof moved === 'string') return null
      const there = { ...now, placements: moved.placements! }
      return newIssues(now, there, glass, props).length ? null : { there, quantity }
    })
    if (next) { now = next.there; up += next.quantity }
  }
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
  return { bases: now.bases, trays: now.trays, placements: now.placements,
    props: sum(placements.filter(lost).map((p) => p.quantity)) - up, trayCount: sum(trays.filter(lost).map((t) => t.count)) - trayCount }
}

/** "6 props now stand on it, 2 came off."; undefined when nothing moved. */
export function roomText({ up, off }: Pick<Room, 'up' | 'off'>): string | undefined {
  if (!up) return off ? `${count(off, 'prop')} came off.` : undefined
  return `${count(up, 'prop')} now ${up === 1 ? 'stands' : 'stand'} on it${off ? `, ${off} came off` : ''}.`
}
