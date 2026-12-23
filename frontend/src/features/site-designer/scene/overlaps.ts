import type { GlassStyle } from '../../design-library/designLibraryApi'
import { fitWarnings, levelsOf, levelKey, onArm2, piecesOf, removePiece, unitLevels, type Level, type PieceRef, type Placement, type PropSize } from '../props/props'
import { baseName, baseTiers, baseWarnings, fromLeftOf, propsAfterMove, shelfOf, type SceneBase } from './bases'
import { BOARD, isWallType, nicheCells, PANEL, type SceneUnitShape } from './geometry'
import { levelOfTray, trayFill, trayLevels, trayPlaces, traySize, trayWarnings, type SceneTray } from './trays'

// Shop visits 21 Dec 2026: bases, trays, props and boards share a level, so nothing may overlap there (part of E.12
// "nothing may stick out"). Screen only, like the rest of E.12. Props of one level are one thing (as before, their pieces
// are not checked against each other) and bases against bases stay with baseWarnings.

/** What stands on a surface, seen from above (unit frame, mm). surface: s<shelf> (the deck is s0), b<board> (a counter's board), a<base> (a base's top). */
export interface Footprint {
  surface: string
  owner: string
  kind: 'base' | 'tray' | 'prop' | 'board'
  x0: number
  x1: number
  z0: number
  z1: number
}

type Unit = SceneUnitShape & { bases?: SceneBase[]; trays?: SceneTray[]; placements?: Placement[] }
type Props = (PropSize & { id: number })[]

/** The surface a level's things stand on: a wall unit's boards stand at the back of the deck, so their props are on the deck. */
export const surfaceOf = (l: Pick<Level, 'onBase' | 'board' | 'shelf'>, glass: GlassStyle) =>
  l.onBase ? `a${l.onBase}` : l.board > 0 && !isWallType(glass) ? `b${l.board}` : `s${l.shelf}`

const box = (surface: string, owner: string, kind: Footprint['kind'], x: number, z: number, w: number, d: number): Footprint =>
  ({ surface, owner, kind, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 })

/** Everything standing on the unit's levels. */
export function footprints(u: Unit, glass: GlassStyle, props: Props): Footprint[] {
  const out: Footprint[] = []
  const bases = u.bases ?? []
  const tiers = baseTiers(u, glass, bases)
  bases.forEach((b, i) => {
    const t = tiers.find((x) => x.baseNo === i + 1)
    if (t) out.push(box(b.onBase ? `a${b.onBase}` : `s${b.shelf ?? 0}`, baseName(bases, i), 'base', t.x, t.z, t.widthMm, t.depthMm))
  })
  ;(u.trays ?? []).forEach((t, i) => {
    const { lengthMm, widthMm } = traySize(t)
    for (const q of trayPlaces(u, glass, t)) out.push(box(t.onBase ? `a${t.onBase}` : `s${t.shelf}`, `Trays ${i + 1}`, 'tray', q.x, q.z, lengthMm, widthMm))
  })
  const own = unitLevels(u, glass)
  for (const l of own.filter((x) => x.board > 0)) {
    // A counter's board lies on the deck; a wall unit's stands against the back panel.
    out.push(isWallType(glass)
      ? { surface: 's0', owner: l.label, kind: 'board', x0: l.x0, x1: l.x1, z0: -u.depthMm / 2 + PANEL, z1: -u.depthMm / 2 + PANEL + BOARD }
      : { surface: 's0', owner: l.label, kind: 'board', x0: l.x0, x1: l.x1, z0: l.z0, z1: l.z1 })
  }
  const levels = levelsOf(u, glass)
  for (const p of u.placements ?? []) {
    const level = levels.find((l) => levelKey(l) === levelKey(p))
    const size = props.find((x) => x.id === p.propId)
    if (!level || !size?.lengthMm || !size.widthMm) continue
    for (const q of piecesOf(p, levels, size)) {
      const turned = onArm2(level, q) // task D.17: a piece on an L's arm 2 stands turned
      out.push(box(surfaceOf(level, glass), `The props on ${level.label}`, 'prop', q.x, q.z, turned ? size.widthMm : size.lengthMm, turned ? size.lengthMm : size.widthMm))
    }
  }
  return out
}

type Edges = Pick<Footprint, 'x0' | 'x1' | 'z0' | 'z1'>
export const overlap = (a: Edges, b: Edges) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.z0 < b.z1 - 1 && b.z0 < a.z1 - 1

/** "Trays 1 and Base 2 overlap." once per pair; on a niche panel, a tray or base across a divider. */
export function overlapWarnings(u: Unit, glass: GlassStyle, props: Props): string[] {
  const all = footprints(u, glass, props)
  const out = new Set<string>()
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    if (a.surface === b.surface && a.owner !== b.owner && !(a.kind === 'base' && b.kind === 'base') && overlap(a, b)) {
      out.add(`${a.owner} and ${b.owner.replace(/^The /, 'the ')} overlap: move one (From left, the margins or the elevation).`)
    }
  }))
  const cells = nicheCells(u, glass)
  if (cells.length) {
    for (const f of all) {
      if ((f.kind === 'tray' || f.kind === 'base') && !cells.some((c) => f.x0 >= c.x0 - 1 && f.x1 <= c.x1 + 1)) out.add(`${f.owner} crosses a niche divider: fit it inside one opening.`)
    }
  }
  return [...out]
}

/**
 * Task F.22: true when one prop moved by dx, dz would newly overlap something on its surface (the other props of its row too)
 * or go further off its level. What it already overlaps does not hold it, so props that overlap can be pulled apart.
 */
export function pieceBlocked(u: Unit, glass: GlassStyle, props: Props, ref: PieceRef, dx: number, dz: number): boolean {
  const list = u.placements ?? []
  const levels = levelsOf(u, glass)
  const p = list[ref.placement]
  const level = p && levels.find((l) => levelKey(l) === levelKey(p))
  const size = p && props.find((x) => x.id === p.propId)
  const q = p && piecesOf(p, levels, size)[ref.piece]
  if (!level || !size?.lengthMm || !size.widthMm || !q) return true
  const surface = surfaceOf(level, glass)
  const from = box(surface, '', 'prop', q.x, q.z, size.lengthMm, size.widthMm)
  const to = box(surface, '', 'prop', q.x + dx, q.z + dz, size.lengthMm, size.widthMm)
  const off = (f: Footprint) => Math.max(level.x0 - f.x0, f.x1 - level.x1, level.z0 - f.z0, f.z1 - level.z1)
  if (off(to) > Math.max(1, off(from))) return true
  return footprints({ ...u, placements: removePiece(list, levels, props, ref) }, glass, props)
    .some((o) => o.surface === surface && overlap(to, o) && !overlap(from, o))
}

/**
 * Task F.23: true when base `index` (0…) put at `fromLeftMm` would newly overlap something on its deck, shelf or base top, or go
 * further off it. Like pieceBlocked, what it already overlaps does not hold it, so bases that overlap can be pulled apart.
 */
export function baseBlocked(u: Unit, glass: GlassStyle, props: Props, index: number, fromLeftMm: number): boolean {
  const bases = u.bases ?? []
  const name = baseName(bases, index)
  const all = footprints(u, glass, props)
  const from = all.find((f) => f.owner === name)
  const to = footprints({ ...u, bases: bases.map((b, i) => (i === index ? { ...b, fromLeftMm } : b)) }, glass, props).find((f) => f.owner === name)
  const level = levelsOf(u, glass).find((l) => levelKey(l) === levelKey({ shelf: bases[index]?.shelf ?? 0, board: 0, onBase: bases[index]?.onBase }))
  if (!from || !to || !level) return true
  const off = (f: Footprint) => Math.max(level.x0 - f.x0, f.x1 - level.x1)
  if (off(to) > Math.max(1, off(from))) return true
  return all.some((o) => o.owner !== name && o.surface === from.surface && overlap(to, o) && !overlap(from, o))
}

/** Everything wrong inside a unit: its bases, trays and props, and what overlaps. */
function unitIssues(u: Unit, glass: GlassStyle, props: Props): string[] {
  const levels = levelsOf(u, glass)
  return [...baseWarnings(u, glass, u.bases ?? []), ...trayWarnings(u, glass, u.trays ?? []), ...overlapWarnings(u, glass, props),
    ...(u.placements ?? []).flatMap((p) => fitWarnings(p, levels, props.find((x) => x.id === p.propId)))]
}

/** Task F.37: what is wrong in the unit after a change that was not wrong before it. `to`: old base number → new, when the change renumbers them. */
export function newIssues(before: Unit, after: Unit, glass: GlassStyle, props: Props, to = (no: number) => no): string[] {
  const known = new Set(unitIssues(before, glass, props).map((p) => p.replace(/\b(base )(\d+)/gi, (_, base: string, no: string) => `${base}${to(Number(no))}`)))
  return unitIssues(after, glass, props).filter((p) => !known.has(p))
}

/**
 * From left of each free place for a base this wide on the deck, a shelf or a base's top: the start of a gap; in a niche opening, its
 * middle. With `depthMm` only what stands in the base's own strip (the middle, front to back) is in the way.
 */
export function freePlaces(u: Unit, glass: GlassStyle, props: Props, on: Pick<Level, 'shelf' | 'onBase'>, widthMm: number, depthMm?: number): number[] {
  const level = levelsOf(u, glass).find((l) => levelKey(l) === levelKey({ ...on, board: 0 }))
  if (!level) return []
  const all = footprints(u, glass, props).filter((f) => f.surface === surfaceOf(level, glass))
  const middle = (level.z0 + level.z1) / 2
  const boxes = depthMm ? inStrip(all, middle - depthMm / 2, middle + depthMm / 2) : all
  const openings = on.onBase ? [] : [...new Map(nicheCells(u, glass).map((c) => [c.x0, c.x1]))]
  return (openings.length ? openings : [[level.x0, level.x1] as const])
    .flatMap(([x0, x1]) => freeStretches(boxes, x0, x1))
    .filter(([a, b]) => b - a >= widthMm)
    .map(([a, b]) => Math.round((openings.length ? (a + b - widthMm) / 2 : a) - level.x0))
}

/**
 * Where a new base goes: the deck, or (task F.36) the first of `shelves` with room when the deck is full. Spread evenly when only
 * bases stand there, else in the first free gap; the first level when nothing fits (task F.41: makeRoom then makes room).
 */
export function newBaseAt(u: Unit, glass: GlassStyle, props: Props, b: SceneBase, shelves: number[]): { shelf: number; fromLeftMm: number | null } {
  const known = new Set(unitIssues(u, glass, props))
  const others = footprints(u, glass, props).filter((f) => f.kind !== 'base')
  for (const shelf of shelves) {
    const gaps = freePlaces(u, glass, props, { shelf }, b.widthMm)
    for (const fromLeftMm of others.some((f) => f.surface === `s${shelf}`) ? gaps : [null, ...gaps]) {
      if (unitIssues({ ...u, bases: [...(u.bases ?? []), { ...b, shelf, fromLeftMm }] }, glass, props).every((p) => known.has(p))) return { shelf, fromLeftMm }
    }
  }
  return { shelf: shelves[0] ?? 0, fromLeftMm: null }
}

/** Task F.36: Spread evenly, level by level (sub-bases with their base's level); a level where that brings a problem keeps its places, unless that is every level (the check then says why). */
export function spreadBases(u: Unit, glass: GlassStyle, props: Props): SceneBase[] {
  const start = u.bases ?? []
  const known = new Set(unitIssues(u, glass, props))
  const spread = (list: SceneBase[], shelf?: number) => list.map((b, i) => (b.fromLeftMm != null && (shelf === undefined || shelfOf(list, i) === shelf) ? { ...b, fromLeftMm: null } : b))
  const next = [...new Set(start.map((_, i) => shelfOf(start, i)))].reduce((bases, shelf) => {
    const to = spread(bases, shelf)
    return unitIssues({ ...u, bases: to, placements: propsAfterMove(u, glass, start, to, u.placements ?? []) }, glass, props).every((p) => known.has(p)) ? to : bases
  }, start)
  return next.every((b, i) => b.fromLeftMm === start[i]!.fromLeftMm) ? spread(start) : next
}

/**
 * Task F.36: base `index` (0…) put on another shelf (0 = the deck) with everything on it: where it stands now or spread evenly when
 * that fits, else in the first free gap; the other bases spread as they do, or keep their places when that would make them hit
 * something. `problems`: what is wrong there when nothing fits (the stick-out check then refuses it).
 */
export function baseOnShelf(u: Unit, glass: GlassStyle, props: Props, index: number, shelf: number): { bases: SceneBase[]; placements: Placement[]; problems: string[] } {
  const bases = u.bases ?? []
  const placements = u.placements ?? []
  const width = bases[index]?.widthMm ?? 0
  const known = new Set(unitIssues(u, glass, props))
  const tiers = baseTiers(u, glass, bases)
  const beside = (b: SceneBase, i: number) => b.onBase === 0 && [shelf, bases[index]?.shelf ?? 0].includes(b.shelf ?? 0) && tiers.some((t) => t.baseNo === i + 1)
  const pinned = bases.map((b, i) => (beside(b, i) ? { ...b, fromLeftMm: fromLeftOf(u, glass, bases, i) } : b))
  const gaps = freePlaces(u, glass, props, { shelf }, width)
  let first: ReturnType<typeof baseOnShelf> | null = null
  for (const others of [bases, pinned]) {
    for (const fromLeftMm of [bases[index]?.fromLeftMm ?? null, null, ...gaps]) {
      const next = others.map((b, i) => (i === index ? { ...bases[i]!, shelf, fromLeftMm } : b))
      const moved = { bases: next, placements: propsAfterMove(u, glass, bases, next, placements) }
      const problems = unitIssues({ ...u, ...moved }, glass, props).filter((p) => !known.has(p))
      if (!problems.length) return { ...moved, problems }
      first ??= { ...moved, problems }
    }
  }
  return first!
}

/** What stands on a tray level (deck = s0, shelf n = sn, base n's top = an), leaving out one group of trays (0…). */
export const besideTrays = (taken: Footprint[], level: Level, glass: GlassStyle, but?: number) => taken.filter((f) => f.surface === surfaceOf(level, glass) && f.owner !== `Trays ${(but ?? -1) + 1}`)

/** Where a group of trays of this width can start on that level (packed from the left, leaving room beside it), and up to where. */
export function trayGap(boxes: Footprint[], level: Pick<Level, 'x0' | 'x1'>, widthMm: number): { fromLeftMm: number | null; end?: number } | null {
  if (!boxes.length) return { fromLeftMm: 0 }
  const gap = freeStretches(boxes, level.x0, level.x1).find(([a, b]) => b - a >= widthMm)
  return gap ? { fromLeftMm: Math.round(gap[0] - level.x0), end: gap[1] } : null
}

/** On a niche panel the dividers are in the way of trays too, from front to back. */
export function nicheDividers(u: Unit, glass: GlassStyle, level: Level): Footprint[] {
  const cells = nicheCells(u, glass)
  return cells.length ? freeStretches(cells, level.x0, level.x1).map(([x0, x1]) => box(surfaceOf(level, glass), '', 'board', (x0 + x1) / 2, (level.z0 + level.z1) / 2, x1 - x0, level.z1 - level.z0)) : []
}

/** Task F.26: where tray group k (0…) goes on another level: as it is when that fits, else the first free gap, else a row in front or behind; null = as it is. */
export function trayOnLevel(u: Unit, glass: GlassStyle, props: Props, k: number, to: Pick<Level, 'shelf' | 'onBase'>): { fromLeftMm: number | null; fromFrontMm: number | null } | null {
  const t = { ...u.trays![k]!, shelf: to.shelf, onBase: to.onBase ?? 0 }
  const level = levelOfTray(trayLevels(u, glass), t)
  if (!level || (t.standing && !t.onBase)) return null
  const moved = { ...u, trays: u.trays!.map((x, i) => (i === k ? t : x)) }
  if (trayFill(u, glass, t) >= t.count && !overlapWarnings(moved, glass, props).some((w) => w.includes(`Trays ${k + 1} `))) return null
  const boxes = [...besideTrays(footprints(u, glass, props), level, glass, k), ...nicheDividers(u, glass, level)]
  const gap = trayGap(boxes, level, t.widthMm)
  if (gap && trayFill(u, glass, { ...t, fromLeftMm: gap.fromLeftMm, fromFrontMm: null }, gap.end) >= t.count) return { fromLeftMm: gap.fromLeftMm, fromFrontMm: null }
  const row = trayRow(level, boxes, t.widthMm, t.depthMm, t.count)
  return row && { fromLeftMm: row.fromLeftMm, fromFrontMm: row.fromFrontMm }
}

/** What stands in the strip z0…z1 (front to back). */
export const inStrip = <T extends Pick<Footprint, 'z0' | 'z1'>>(boxes: T[], z0: number, z1: number) => boxes.filter((b) => b.z0 < z1 - 1 && z0 < b.z1 - 1)

/**
 * Task F.26 (owner, 22 Dec 2026): room for one row of at least `need` flat trays in front of what stands on a deep level, else
 * behind it (bases stand in the middle, front to back); null when neither has room.
 */
export function trayRow(level: Pick<Level, 'x0' | 'x1' | 'z0' | 'z1'>, boxes: Footprint[], widthMm: number, depthMm: number, need = 1) {
  const back = Math.floor(level.z1 - level.z0 - depthMm)
  for (const fromFrontMm of back > 0 ? [0, back] : []) {
    const z1 = level.z1 - fromFrontMm
    const gap = freeStretches(inStrip(boxes, z1 - depthMm, z1), level.x0, level.x1).find(([a, b]) => b - a >= widthMm * need)
    if (gap) return { fromLeftMm: Math.round(gap[0] - level.x0), fromFrontMm, count: Math.floor((gap[1] - gap[0]) / widthMm) }
  }
  return null
}

/** The free stretches of x0…x1 between the footprints, left to right. */
export function freeStretches(boxes: Pick<Footprint, 'x0' | 'x1'>[], x0: number, x1: number): [number, number][] {
  const out: [number, number][] = []
  let at = x0
  for (const b of [...boxes].sort((p, q) => p.x0 - q.x0)) {
    if (b.x0 > at) out.push([at, Math.min(b.x0, x1)])
    at = Math.max(at, b.x1)
  }
  if (at < x1) out.push([at, x1])
  return out.filter(([a, b]) => b > a)
}
