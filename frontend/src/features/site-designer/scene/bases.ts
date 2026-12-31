import type { GlassStyle } from '../../design-library/designLibraryApi'
import { GONE, overhang, unitLevels, type Level, type PiecePosition, type Placement } from '../props/props'
import type { Point } from '../plan/plan'
import { shapesOverlap } from '../plan/units'
import { isBoxCase, isWallType, nicheCells, outlineOf, railHeights, turnAbout, wholeTurn, type SceneUnitShape, type Turn } from './geometry'

// Task E.8a (owner, 17 Dec 2026): bases and sub-bases on a unit's flat deck or (task F.36, 23 Dec 2026) a shelf. Same rules
// as the server's ShopBase, DesignLayout.BaseTiers and DesignLayout.ShelfProblem.

export const BASE_SHAPES = ['Rectangle', 'Rounded', 'Round', 'Oval', 'Hexagon'] as const
export type BaseShape = (typeof BASE_SHAPES)[number]
export const BASE_SHAPE_NAMES: Record<BaseShape, string> = { Rectangle: 'Rectangle', Rounded: 'Rounded corners', Round: 'Round', Oval: 'Oval', Hexagon: 'Hexagon' }

export const BASE_PRINTS = ['None', 'Top', 'Sides', 'TopAndSides'] as const
export type BasePrint = (typeof BASE_PRINTS)[number]
export const BASE_PRINT_NAMES: Record<BasePrint, string> = { None: 'No print', Top: 'On the top', Sides: 'On the sides', TopAndSides: 'Top and sides' }

export const [MAX_BASES, MIN_BASE_MM, MAX_BASE_MM, MIN_BASE_HEIGHT_MM, MAX_BASE_HEIGHT_MM, MAX_TIERS, MIN_STEP_MM, MAX_STEP_MM, DEFAULT_STEP_MM] =
  [40, 20, 3000, 10, 1000, 5, 10, 500, 40]
export const TOP_TOO_SMALL = 'The top tier would be too small: use fewer tiers or a smaller step.'

/** A base (or a sub-base: onBase = the number of the base it stands on, 1…; 0 = on the deck or a shelf). */
export interface SceneBase {
  onBase: number
  /** Task F.36: 0 (or missing) = the deck, 1… = a shelf, like trays. A sub-base goes where its base goes. */
  shelf?: number
  shape: BaseShape
  widthMm: number
  depthMm: number
  heightMm: number
  tiers: number
  stepMm: number
  colourId: number | null
  printBackdropId: number | null
  printOn: BasePrint
  /** Task E.8b: the Design library base type it came from (names the quotation line) and its price, ₹ per piece. */
  baseTypeId?: number | null
  rate?: number
  /** Task E.8c: moved by hand: mm from the left end of the deck (or of its base's top) to its left edge; null = spread evenly. */
  fromLeftMm?: number | null
  /** Task K.3: mm from the front edge of what it stands on to its own front edge; null = in the middle, front to back. */
  fromFrontMm?: number | null
  /** Task K.3: turned about its own centre (0-359, clockwise seen from above); a sub-base turns with its base as well. */
  turnDegrees?: number
  /** Task K.3: standing on a step this high (mm). */
  raiseMm?: number
}

/** One tier of a placed base: centre (x across, z to the front, mm in the unit's frame), bottom above the floor, size. */
export interface BaseTier {
  baseNo: number
  x: number
  z: number
  bottom: number
  widthMm: number
  depthMm: number
  heightMm: number
  /** The base's top tier (where a printed top goes). */
  top: boolean
  /** Task K.3: its whole turn about its centre (with its base's); missing = 0. */
  turnDegrees?: number
}

/** Why a unit cannot hold bases on its deck (null = it can): it must be flat (ShopBase.NotAllowedOn). A shelf always is. */
export const basesNotAllowed = (u: Pick<SceneUnitShape, 'deckStyle'>): string | null => ((u.deckStyle ?? 'Flat') !== 'Flat' ? 'Bases need a flat deck.' : null)

/** Task F.36: the shelf base `index` (0…) stands on (0 = the deck); a sub-base's is its base's. */
export function shelfOf(bases: Pick<SceneBase, 'onBase' | 'shelf'>[], index: number): number {
  const b = bases[index]
  return (b?.onBase ? bases[b.onBase - 1] : b)?.shelf ?? 0
}

/** The levels a base may stand on: the deck and the shelves (not boards, not a Dikko board's hanging rows). */
export const baseGrounds = (u: SceneUnitShape, glass: GlassStyle): Level[] => unitLevels(u, glass).filter((l) => l.board === 0 && !l.hang)

/** Width of a base's top tier. */
export const topWidth = (b: Pick<SceneBase, 'widthMm' | 'tiers' | 'stepMm'>) => b.widthMm - 2 * b.stepMm * (b.tiers - 1)

/** The top tier keeps at least 20 mm each way. */
export const topFits = (b: Pick<SceneBase, 'widthMm' | 'depthMm' | 'tiers' | 'stepMm'>) => Math.min(b.widthMm, b.depthMm) - 2 * b.stepMm * (b.tiers - 1) >= MIN_BASE_MM

/**
 * Bases spread evenly across the deck or their shelf, sub-bases across the top tier of their base, each centred front to back; every
 * tier as its own block, lowest first. Bases wider than the room simply overlap (baseWarnings says so). A base whose shelf is gone is left out, with its sub-bases.
 */
export function baseTiers(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[]): BaseTier[] {
  if (!bases.length) return []
  const placed: { x: number; z: number; bottom: number; turn: number }[] = []
  const tiers: BaseTier[] = []
  const spread = (onBase: number, shelf: number, x0: number, x1: number, z0: number, z1: number, floor: number, turned?: Turn) => {
    const mine = bases.map((b, i) => ({ b, i })).filter(({ b }) => b.onBase === onBase && (onBase > 0 || (b.shelf ?? 0) === shelf))
    const gap = (x1 - x0 - mine.reduce((s, { b }) => s + b.widthMm, 0)) / (mine.length + 1)
    let at = x0 + gap
    for (const { b, i } of mine) {
      const flat = { x: (b.fromLeftMm != null ? x0 + b.fromLeftMm : at) + b.widthMm / 2, z: b.fromFrontMm != null ? z1 - b.fromFrontMm - b.depthMm / 2 : (z0 + z1) / 2 } // task E.8c: moved by hand
      const [{ x, z }, bottom, turn] = [turned?.degrees ? turnAbout(turned, flat.x, flat.z) : flat, floor + (b.raiseMm ?? 0), wholeTurn((turned?.degrees ?? 0) + (b.turnDegrees ?? 0))]
      placed[i] = { x, z, bottom, turn }
      at += b.widthMm + gap
      const each = b.heightMm / b.tiers
      for (let t = 0; t < b.tiers; t++) {
        tiers.push({ baseNo: i + 1, x, z, bottom: bottom + t * each, widthMm: b.widthMm - 2 * b.stepMm * t, depthMm: b.depthMm - 2 * b.stepMm * t, heightMm: each, top: t === b.tiers - 1, ...(turn ? { turnDegrees: turn } : {}) })
      }
    }
  }
  for (const l of baseGrounds(u, glass)) spread(0, l.shelf, l.x0, l.x1, l.z0, l.z1, l.y)
  bases.forEach((b, i) => {
    const p = placed[i]
    const deep = topWidth({ ...b, widthMm: b.depthMm })
    if (b.onBase === 0 && p) spread(i + 1, 0, p.x - topWidth(b) / 2, p.x + topWidth(b) / 2, p.z - deep / 2, p.z + deep / 2, p.bottom + b.heightMm, { x: p.x, z: p.z, degrees: p.turn })
  })
  return tiers
}

/** Warnings for a unit's bases: not allowed there, the shelf is gone, more width than the deck, shelf or base below has, deeper than it, or taller than the room above it. */
export function baseWarnings(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[]): string[] {
  const grounds = baseGrounds(u, glass)
  if (!bases.length || !grounds.length) return []
  const out: string[] = []
  const groundOf = (i: number) => grounds.find((l) => l.shelf === shelfOf(bases, i))
  const nameOf = (l: Level) => (l.shelf || isBoxCase(u, glass) ? l.label : 'the deck')
  // Task K.3: one of them stands in a row of its own or is turned: the footprints count, not the widths side by side.
  const free = (b: SceneBase) => b.fromFrontMm != null || !!b.turnDegrees
  const freely = (onBase: number, shelf: number) => bases.some((b, i) => free(b) && b.onBase === onBase && shelfOf(bases, i) === shelf)
  for (const l of grounds) {
    const here = bases.filter((b) => b.onBase === 0 && (b.shelf ?? 0) === l.shelf)
    if (freely(0, l.shelf)) continue
    const room = Math.round(l.x1 - l.x0)
    const need = here.reduce((s, b) => s + b.widthMm, 0)
    if (need > room) out.push(`The bases need ${need} mm across; ${nameOf(l)} has ${room} mm.`)
    if (here.some((b) => b.depthMm > l.z1 - l.z0)) out.push(`A base is deeper than ${nameOf(l)} (${Math.round(l.z1 - l.z0)} mm).`)
  }
  bases.forEach((b, i) => {
    if (b.onBase !== 0) return
    const ground = groundOf(i)
    if (!ground) out.push(`Base ${i + 1}: ${railHeights(u, glass).length ? "A Dikko board's rows cannot hold bases." : `Shelf ${b.shelf} is ${GONE}: choose another level under On.`}`)
    const subs = bases.filter((s) => s.onBase === i + 1)
    if (!freely(i + 1, shelfOf(bases, i)) && subs.reduce((s, x) => s + x.widthMm, 0) > topWidth(b)) out.push(`The sub-bases on base ${i + 1} need more than its top (${topWidth(b)} mm).`)
    const tall = (b.raiseMm ?? 0) + b.heightMm + Math.max(0, ...subs.map((x) => (x.raiseMm ?? 0) + x.heightMm))
    if (ground && Number.isFinite(ground.clear) && tall > ground.clear) out.push(`Base ${i + 1}${subs.length ? ' with its sub-bases' : ''} is ${tall} mm tall; ${nameOf(ground)} has ${Math.floor(ground.clear)} mm free.`)
  })
  // Task E.8c: a base moved by hand must stay on what it stands on and off its neighbours.
  const tiers = baseTiers(u, glass, bases)
  const foot = (no: number) => tiers.find((t) => t.baseNo === no)
  const levels = [...grounds, ...topsOf(u, glass, bases, tiers)]
  bases.forEach((b, i) => {
    const t = foot(i + 1)
    if (!t) return
    if (freely(b.onBase, shelfOf(bases, i))) {
      const on = levels.find((l) => (b.onBase ? l.onBase === b.onBase : !l.onBase && l.shelf === shelfOf(bases, i)))!
      if (overhang(on, { x: t.x, z: t.z, turn: t.turnDegrees }, t.widthMm, t.depthMm) > 1) out.push(`${baseName(bases, i)} runs past ${b.onBase ? `the top of base ${b.onBase}` : nameOf(on)}.`)
      bases.forEach((o, j) => {
        const q = j > i && o.onBase === b.onBase && shelfOf(bases, j) === shelfOf(bases, i) ? foot(j + 1) : undefined
        if (q && shapesOverlap(cornersOf(t), cornersOf(q))) out.push(`${baseName(bases, i)} and ${baseName(bases, j).toLowerCase()} overlap.`)
      })
      return
    }
    if (b.fromLeftMm == null) return
    const [lo, hi] = areaOf(u, glass, bases, tiers, i)
    if (t.x - t.widthMm / 2 < lo - 0.5 || t.x + t.widthMm / 2 > hi + 0.5) out.push(`${baseName(bases, i)} runs past ${b.onBase ? `the top of base ${b.onBase}` : nameOf(groundOf(i)!)}.`)
    bases.forEach((o, j) => {
      if (j === i || o.onBase !== b.onBase || shelfOf(bases, j) !== shelfOf(bases, i)) return
      const q = foot(j + 1)
      if (q && Math.abs(t.x - q.x) < (t.widthMm + q.widthMm) / 2 - 0.5) out.push(`${baseName(bases, Math.min(i, j))} and ${baseName(bases, Math.max(i, j)).toLowerCase()} overlap.`)
    })
  })
  return [...new Set(out)]
}

/** "Base 1" / "Sub-base 2" for base `i` (0…). */
export const baseName = (bases: Pick<SceneBase, 'onBase'>[], i: number) => `${bases[i]?.onBase ? 'Sub-base' : 'Base'} ${i + 1}`

/** Task K.3: a base's corners seen from above, as points of the plan (y to the front). */
export const cornersOf = (t: Pick<BaseTier, 'x' | 'z' | 'widthMm' | 'depthMm' | 'turnDegrees'>): Point[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const c = turnAbout({ x: t.x, z: t.z, degrees: t.turnDegrees ?? 0 }, t.x + (a! * t.widthMm) / 2, t.z + (b! * t.depthMm) / 2); return { x: c.x, y: c.z } })

/** Left and right ends of what base `index` (0…) stands on: the deck, its shelf or its base's top tier. */
function areaOf(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[], tiers: BaseTier[], index: number): [number, number] {
  const { onBase } = bases[index]!
  if (onBase === 0) {
    const ground = baseGrounds(u, glass).find((l) => l.shelf === shelfOf(bases, index))
    return ground ? [ground.x0, ground.x1] : [0, 0]
  }
  const top = tiers.filter((t) => t.baseNo === onBase).at(-1)
  const half = top ? top.widthMm / 2 : topWidth(bases[onBase - 1]!) / 2
  return [(top?.x ?? 0) - half, (top?.x ?? 0) + half]
}

/** Task E.8c: where base `index` (0…) stands now, as mm from the left end of the deck, its shelf or its base's top (as typed in From left). */
export function fromLeftOf(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[], index: number): number {
  const tiers = baseTiers(u, glass, bases)
  const t = tiers.find((x) => x.baseNo === index + 1)
  return t ? Math.round(beforeTurn(bases, tiers, index, t).x - t.widthMm / 2 - areaOf(u, glass, bases, tiers, index)[0]) : 0
}

/** Task K.3: where it stands now as mm from the front edge of the deck, its shelf or its base's top (as typed in From front). */
export function fromFrontOf(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[], index: number): number {
  const tiers = baseTiers(u, glass, bases)
  const t = tiers.find((x) => x.baseNo === index + 1)
  const { onBase } = bases[index]!
  const top = tiers.filter((x) => x.baseNo === onBase).at(-1)
  const front = top ? top.z + top.depthMm / 2 : baseGrounds(u, glass).find((l) => l.shelf === shelfOf(bases, index))?.z1
  return t && front !== undefined ? Math.round(front - beforeTurn(bases, tiers, index, t).z - t.depthMm / 2) : 0
}

/** A sub-base's middle before its base was turned: its own places are measured there. */
function beforeTurn(bases: SceneBase[], tiers: BaseTier[], index: number, t: BaseTier) {
  const under = tiers.find((x) => x.baseNo === bases[index]!.onBase)
  return under?.turnDegrees ? turnAbout({ x: under.x, z: under.z, degrees: under.turnDegrees }, t.x, t.z, true) : { x: t.x, z: t.z }
}

/**
 * Task E.8c: the top of each base and sub-base as a level props stand on ("Base 2", "Sub-base 3"): its top tier's box, with
 * the room left above it. shortcut: a round, oval or hexagon top is used as its box; the stick-out check only sees that box.
 */
export function baseLevels(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[]): Level[] {
  if (!bases.length) return []
  return topsOf(u, glass, bases, baseTiers(u, glass, bases))
}

function topsOf(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[], tiers: BaseTier[]): Level[] {
  const grounds = baseGrounds(u, glass)
  return bases.flatMap((_, i) => {
    const t = tiers.filter((x) => x.baseNo === i + 1).at(-1)
    const ground = grounds.find((l) => l.shelf === shelfOf(bases, i))
    if (!t || !ground) return []
    const y = t.bottom + t.heightMm
    return [{ shelf: 0, board: 0, onBase: i + 1, label: baseName(bases, i), ...(ground.shelf ? { onShelf: ground.shelf } : {}), x0: t.x - t.widthMm / 2, x1: t.x + t.widthMm / 2, z0: t.z - t.depthMm / 2, z1: t.z + t.depthMm / 2, y, clear: ground.clear - (y - ground.y), ...(t.turnDegrees ? { turned: { x: t.x, z: t.z, degrees: t.turnDegrees } } : {}) }]
  })
}

/**
 * Task F.36: the unit as if it still had the shelves its bases name, to work out where a base on a shelf that is gone stood: all its
 * shelves or niche rows have the same length and depth. Not on a hexagon wall unit (a shelf's length there depends on its height).
 */
function withLostShelves(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[]): SceneUnitShape {
  const most = Math.max(0, ...bases.map((b) => b.shelf ?? 0))
  if (isWallType(glass) && u.topShape === 'Hexagon') return u
  if (isBoxCase(u, glass)) return u
  if (nicheCells(u, glass).length) return { ...u, nichesDown: Math.max(u.nichesDown ?? 1, most + 1) }
  return { ...u, railGapMm: 0, shelfHeights: Array.from({ length: most }, (_, i) => ((i + 1) * (u.heightMm - u.baseHeightMm)) / (most + 1)) }
}

/**
 * Task E.8c: the unit's bases changed to `next` (moved by hand, spread again, task F.36: put on another level; same list otherwise):
 * props placed by hand on a base that moved move with it, so they stay on it
 * (spread evenly when where it stood is not known).
 */
export const propsAfterMove = (u: SceneUnitShape, glass: GlassStyle, before: SceneBase[], next: SceneBase[], placements: Placement[]): Placement[] => afterMove(u, glass, before, next, placements)

/** Task K.3: the same for trays placed by hand; the others follow by themselves. */
export const traysAfterMove = <T extends OnBase>(u: SceneUnitShape, glass: GlassStyle, before: SceneBase[], next: SceneBase[], trays: T[]): T[] => afterMove(u, glass, before, next, trays)

type OnBase = { onBase?: number; positions?: PiecePosition[] | null }
function afterMove<T extends OnBase>(u: SceneUnitShape, glass: GlassStyle, before: SceneBase[], next: SceneBase[], things: T[]): T[] {
  const lost = withLostShelves(u, glass, [...before, ...next])
  const [a, b] = [before, next].map((list) => [...baseLevels(u, glass, list), ...baseLevels(lost, glass, list)]) as [Level[], Level[]] // the real unit first
  const round = (by: number) => Math.sign(by) * Math.round(Math.abs(by)) // halves round the same both ways, so Undo lands exactly back
  return things.map((p) => {
    const to = b.find((l) => l.onBase === p.onBase)
    if (!p.onBase || !p.positions || !to) return p
    const from = a.find((l) => l.onBase === p.onBase)
    if (!from) return { ...p, positions: null }
    const [dx, dz] = [round((to.x0 + to.x1 - from.x0 - from.x1) / 2), round((to.z0 + to.z1 - from.z0 - from.z1) / 2)]
    const degrees = wholeTurn((to.turned?.degrees ?? 0) - (from.turned?.degrees ?? 0))
    if (degrees) { // task K.3: they turn with it
      const about = { x: (from.x0 + from.x1) / 2, z: (from.z0 + from.z1) / 2, degrees }
      return { ...p, positions: p.positions.map((q) => { const at = turnAbout(about, q.x, q.z); return { ...q, x: Math.round(at.x + dx), z: Math.round(at.z + dz), turn: wholeTurn((q.turn ?? 0) + degrees) } }) }
    }
    return dx || dz ? { ...p, positions: p.positions.map((q) => ({ ...q, x: q.x + dx, z: q.z + dz })) } : p
  })
}

/** Task E.8c: props after the bases were renumbered (`to`: old number → new, 0 = gone): props on a gone base go to the deck or shelf it stood on (`shelf`), spread evenly. */
export const propsRenumbered = (placements: Placement[], to: (no: number) => number, shelf = 0): Placement[] =>
  placements.map((p) => {
    if (!p.onBase) return p
    const no = to(p.onBase)
    return no ? (no === p.onBase ? p : { ...p, onBase: no }) : { ...p, onBase: 0, shelf, positions: null }
  })

/** 21 Dec 2026: trays after the bases were renumbered, like propsRenumbered: trays on a gone base go to the deck or shelf it stood on, spread. */
export const traysRenumbered = <T extends { onBase?: number; shelf?: number; fromLeftMm?: number | null; fromFrontMm?: number | null }>(trays: T[], to: (no: number) => number, shelf = 0): T[] =>
  trays.map((t) => {
    if (!t.onBase) return t
    const no = to(t.onBase)
    return no ? (no === t.onBase ? t : { ...t, onBase: no }) : { ...t, onBase: 0, shelf, fromLeftMm: null, fromFrontMm: null }
  })

/** A tier's outline seen from above, centred (y to the front): rounded corners are 15% of the shorter side. */
export function baseOutline(shape: BaseShape, widthMm: number, depthMm: number): Point[] {
  if (shape !== 'Rounded') return outlineOf(shape === 'Round' ? 'Circle' : shape === 'Oval' ? 'Oval' : shape === 'Hexagon' ? 'Hexagon' : 'Flat', widthMm, depthMm)
  const [a, b, r] = [widthMm / 2, depthMm / 2, 0.15 * Math.min(widthMm, depthMm)]
  const corners = [[a - r, b - r, 0], [-a + r, b - r, 1], [-a + r, -b + r, 2], [a - r, -b + r, 3]] as const
  return corners.flatMap(([cx, cy, q]) => Array.from({ length: 7 }, (_, i) => {
    const t = (Math.PI / 2) * (q + i / 6)
    return { x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) }
  }))
}

/** Ready-made bases (the owner's reference pictures), sizes in mm; the person changes any of them afterwards. */
/** Task E.8b: bases with the same type, size, colour, print and price are one quotation line (as the server counts them). */
export function countBases<T extends SceneBase>(bases: T[]): { base: T; count: number }[] {
  const rows = new Map<string, { base: T; count: number }>()
  for (const b of bases) {
    const key = [b.baseTypeId ?? '', b.shape, b.widthMm, b.shape === 'Round' ? b.widthMm : b.depthMm, b.heightMm, b.tiers, b.tiers > 1 ? b.stepMm : '', b.colourId ?? '', b.printOn === 'None' ? '' : b.printBackdropId, b.printOn, b.rate ?? 0].join('|')
    const row = rows.get(key)
    if (row) row.count++
    else rows.set(key, { base: b, count: 1 })
  }
  return [...rows.values()]
}

/** Adds a sub-base on base number `parent` (1…), after that base's other sub-bases; later sub-bases keep pointing at their base. */
export function withSubBase<T extends Pick<SceneBase, 'onBase'>>(list: T[], parent: number, sub: T): T[] {
  const at = subBaseAt(list, parent)
  const shifted = list.map((b) => (b.onBase > at ? { ...b, onBase: b.onBase + 1 } : b))
  return [...shifted.slice(0, at), { ...sub, onBase: parent }, ...shifted.slice(at)]
}

/** Where withSubBase puts a new sub-base of base `parent`: just after the parent and its sub-bases. Numbers above it go up by one. */
export function subBaseAt(list: Pick<SceneBase, 'onBase'>[], parent: number): number {
  let at = parent
  while (at < list.length && list[at]!.onBase === parent) at++
  return at
}

/** Task E.8c: the numbers after withoutBase(list, index): old number → new, 0 = removed. */
export function numbersAfterRemoving(list: Pick<SceneBase, 'onBase'>[], index: number): (no: number) => number {
  const gone = list.map((b, i) => i === index || (list[index]?.onBase === 0 && b.onBase === index + 1)).flatMap((g, i) => (g ? [i + 1] : []))
  return (no) => (gone.includes(no) ? 0 : no - gone.filter((g) => g < no).length)
}

/** Removes base `index` (0…) and, for a base on the deck, its sub-bases; the rest keep pointing at their base. */
export function withoutBase<T extends Pick<SceneBase, 'onBase'>>(list: T[], index: number): T[] {
  const no = index + 1
  const gone = new Set(list.map((b, i) => (i === index || (list[index]?.onBase === 0 && b.onBase === no) ? i : -1)).filter((i) => i >= 0))
  const shift = (n: number) => n - [...gone].filter((i) => i + 1 < n).length
  return list.filter((_, i) => !gone.has(i)).map((b) => (b.onBase > 0 ? { ...b, onBase: shift(b.onBase) } : b))
}
