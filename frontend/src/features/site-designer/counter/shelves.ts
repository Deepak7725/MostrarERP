// Task K.2a: a counter's levels: put one in, take one out, move it, copy it, empty it, and the sizes of the whole. Plain functions on the
// unit's form values; each gives a whole new unit, so the page writes it once and one Undo takes it back.
// Level 0 is the deck, 1… the shelves from the bottom. People see them as Shelf 1, Shelf 2… (levelsNamed). On a Dikko board 1… are the rows
// that hang (task K.2b); in a niche counter each box is a level, by its place in the case (task K.5).
import { formatLength, type LengthUnit } from '../../../shared/length/lengthUnit'
import type { DesignProp, GlassStyle } from '../../design-library/designLibraryApi'
import { evenRows, FIRST_ROW_MM, MAX_ROWS, shiftPieces, unitLevels, type Level, type PiecePosition, type Placement } from '../props/props'
import { baseTiers, fromLeftOf, MAX_BASES, shelfOf } from '../scene/bases'
import { DRAWER_BASE_MESSAGE, drawersFit, isNiche, isWallType, joinBoxes, MAX_NICHES, NICHE_FRAME, nicheBoxes, PANEL, type NicheBox } from '../scene/geometry'
import { unitFromValues, type SceneUnit } from '../scene/look'
import { footprints, freePlaces, newIssues, overlap, trayOnLevel } from '../scene/overlaps'
import { MAX_TRAY_GROUPS } from '../scene/trays'
import { parseShelves, type UnitValues } from '../siteDesignSchema'
import type { ShelfLook } from '../siteDesignsApi'
import type { GroupHit } from '../scene/drag'
import { addLike, atWidth, centreTrays, forward, retidy, stoodTidy, tidyAgain } from './arrange'

export interface Env {
  glass: GlassStyle
  props: DesignProp[]
}
/** What found no place: a prop, tray or base by its number in the library, and how many. */
export interface Lost {
  kind: 'prop' | 'tray' | 'base'
  id: number | null
  n: number
}
/** The change made, or why it cannot be (raw words of the checks: show them through peopleText). */
export type Result = { unit: UnitValues; why?: undefined } | { unit?: undefined; why: string }

/** Two shelves are never closer than this. */
export const MIN_GAP_MM = 60
export const MAX_SHELVES = 20
/** A box of a niche counter is never made narrower or lower than this inside. */
const MIN_BOX_MM = 100
/** The glass is never made lower than this: at 0 a counter has no glass any more, and nowhere to put a ring. */
const MIN_GLASS_MM = 100

export const sceneOf = (u: UnitValues): SceneUnit => ({ ...unitFromValues(u), shelfLooks: u.shelfLooks ?? [] })
export const shelvesOf = (u: UnitValues): number[] => parseShelves(u.shelfHeights) ?? []
const withShelves = (u: UnitValues, heights: number[]): UnitValues => ({ ...u, shelfHeights: heights.join(', ') })

/** A Dikko board: its shelf heights are rows on rails. */
export const isBoard = (u: Pick<UnitValues, 'railGapMm'>) => u.railGapMm > 0
/** The levels a person can open, lowest first; a Dikko board's rows too, which hold no bases. */
export const groundsOf = (u: UnitValues, { glass }: Pick<Env, 'glass'>): Level[] => levelsToOpen(sceneOf(u), glass)
const levelsToOpen = (u: SceneUnit, glass: GlassStyle) => unitLevels(u, glass).filter((l) => l.board === 0)

/** The deck or shelf a thing is on, also when it stands on a base there: the one answer to "what is on this shelf". */
export const groundShelf = (item: { shelf?: number; onBase?: number }, bases: UnitValues['bases']): number => (item.onBase ? shelfOf(bases, item.onBase - 1) : (item.shelf ?? 0))

/** What stands on one shelf, with everything on its bases. */
export function onShelf(u: UnitValues, shelf: number) {
  const here = (x: { shelf?: number; onBase?: number }) => groundShelf(x, u.bases) === shelf
  const [bases, trays, placements] = [u.bases.filter(here), u.trays.filter(here), u.placements.filter(here)]
  return { bases, trays, placements, count: bases.length + trays.reduce((n, t) => n + t.count, 0) + placements.reduce((n, p) => n + p.quantity, 0) }
}

/** What is wrong with the cabinet itself. */
function shapeProblems(u: UnitValues, env: Pick<Env, 'glass'>): string[] {
  const shelves = shelvesOf(u)
  const out: string[] = []
  if (shelves.some((h, i) => h - (shelves[i - 1] ?? 0) < MIN_GAP_MM)) out.push(`The ${isBoard(u) ? 'rows' : 'shelves'} would be too close together.`)
  if (shelves.length && shelves.at(-1)! > roomOf(u, env) - MIN_GAP_MM) out.push(`Shelf ${shelves.length} would be above the top.`)
  if (u.nicheMerges) {
    const each = (whole: number, n: number) => (whole - (n + 1) * NICHE_FRAME) / n
    if (each(u.widthMm, u.nichesAcross) < MIN_BOX_MM) out.push('The boxes would be too narrow. Make the counter wider first.')
    if (each(u.heightMm - u.baseHeightMm, u.nichesDown) < MIN_BOX_MM) out.push('The boxes would be too low. Make the counter higher first.')
  }
  if (!drawersFit(u.drawerCount, u.baseHeightMm)) out.push(DRAWER_BASE_MESSAGE)
  return out
}

/** Problems a change brings that were not there before; [] = it can be made. */
export function problems(before: UnitValues, after: UnitValues, env: Env): string[] {
  const had = shapeProblems(before, env)
  const shape = shapeProblems(after, env).filter((p) => !had.includes(p))
  return shape.length ? shape : newIssues(sceneOf(before), sceneOf(after), env.glass, env.props)
}

const checked = (before: UnitValues, after: UnitValues, env: Env): Result => {
  const why = problems(before, after, env)[0]
  return why ? { why } : { unit: after }
}

// ----- Shelves in and out -----

/** mm free above the deck, with no shelf in the way. */
export function roomOf(u: UnitValues, { glass }: Pick<Env, 'glass'>): number {
  const deck = unitLevels({ ...sceneOf(u), shelfHeights: [] }, glass)[0]
  return deck && Number.isFinite(deck.clear) ? Math.floor(deck.clear) : Math.max(0, u.heightMm - u.baseHeightMm)
}

/** Even gaps; a Dikko board's first row hangs low over the flat part and the rest share what is above it. */
export function evenHeights(u: Pick<UnitValues, 'railGapMm'>, n: number, room: number) {
  const heights = isBoard(u) ? evenRows(n, FIRST_ROW_MM, (room - FIRST_ROW_MM) / n) : evenRows(n, room / (n + 1), room / (n + 1))
  return heights.map((h) => Math.round(h / 10) * 10)
}
/** Within 10 mm of even, so a counter that was even stays even when its size changes. */
export const isEven = (u: UnitValues, env: Pick<Env, 'glass'>) => evenHeights(u, shelvesOf(u).length, roomOf(u, env)).every((h, i) => Math.abs(h - shelvesOf(u)[i]!) <= 10)

/** Every level number through `to`, on placements, bases, trays and the shelves' own looks. Things on a base have no number of their own. */
function renumber(u: UnitValues, to: (shelf: number) => number): UnitValues {
  const move = <T extends { shelf?: number; onBase?: number }>(x: T): T => (x.onBase ? x : { ...x, shelf: to(x.shelf ?? 0) })
  return {
    ...u, bases: u.bases.map(move), trays: u.trays.map(move), placements: u.placements.map((p) => (p.board > 0 ? p : move(p))),
    shelfLooks: (u.shelfLooks ?? []).map((l) => ({ ...l, shelf: to(l.shelf) })),
  }
}

/** One more shelf: even gaps stay even (the new one goes on top), else it goes in the middle of the tallest gap that takes it. */
export function addShelf(u: UnitValues, env: Env): Result & { shelf?: number } {
  const [heights, room] = [shelvesOf(u), roomOf(u, env)]
  const n = heights.length
  const [most, called] = isBoard(u) ? [MAX_ROWS, 'row'] : [MAX_SHELVES, 'shelf']
  if (n >= most) return { why: isBoard(u) ? `A board has at most ${most} rows.` : `A counter has at most ${most} shelves.` }
  let why = `There is no room for another ${called}.`
  if (isEven(u, env)) {
    const even = checked(u, withShelves(u, evenHeights(u, n + 1, room)), env)
    if (even.unit) return { ...even, shelf: n + 1 }
    if (n) why = even.why
  }
  const ends = [0, ...heights, room]
  const gaps = ends.slice(1).map((end, i) => ({ i, size: end - ends[i]! })).sort((a, b) => b.size - a.size)
  for (const { i, size } of gaps) {
    if (size < 2 * MIN_GAP_MM) break
    const at = ends[i]! + Math.round(size / 20) * 10
    const next = checked(u, withShelves(renumber(u, (s) => (s > i ? s + 1 : s)), [...heights.slice(0, i), at, ...heights.slice(i)]), env)
    if (next.unit) return { ...next, shelf: i + 1 }
  }
  return { why }
}

/** Takes a shelf (1…) out. Things on it go down to the one below, as many as fit there (`left` = what did not), or go with it. */
export function removeShelf(u: UnitValues, env: Env, shelf: number, things: 'down' | 'remove'): { unit: UnitValues; left: Lost[] } {
  const set = lift(u, shelf)
  const gone = clearShelf(u, shelf)
  const bare = withShelves(
    renumber({ ...gone, shelfLooks: (gone.shelfLooks ?? []).filter((l) => l.shelf !== shelf) }, (s) => (s > shelf ? s - 1 : s)),
    shelvesOf(u).filter((_, i) => i !== shelf - 1),
  )
  return things === 'down' ? put(bare, env, shelf - 1, set) : { unit: bare, left: [] }
}

export const evenShelves = (u: UnitValues, env: Env): Result => checked(u, withShelves(u, evenHeights(u, shelvesOf(u).length, roomOf(u, env))), env)

// ----- Sizes: they stop at the last one that fits -----

export interface Sized {
  unit: UnitValues
  value: number
  /** Why it went no further; null = it went all the way. */
  why: string | null
}

/** The value nearest to `want` that brings no problem, on 10 mm steps back towards `from` (which is fine as it is). */
export function lastFit(u: UnitValues, env: Env, from: number, want: number, make: (value: number) => UnitValues): Sized {
  const at = (value: number) => {
    const unit = make(value)
    return { unit, value, why: problems(u, unit, env)[0] ?? null }
  }
  const all = at(want)
  if (!all.why || from === want) return all.why ? { unit: u, value: from, why: all.why } : all
  let [good, bad] = [{ unit: u, value: from }, all]
  while (Math.abs(bad.value - good.value) > 10) {
    const half = Math.round((good.value + bad.value) / 20) * 10
    if (half === good.value || half === bad.value) break
    const next = at(half)
    if (next.why) bad = next
    else good = next
  }
  return { ...good, why: bad.why }
}

export type SizeField = 'widthMm' | 'heightMm' | 'depthMm' | 'baseHeightMm'

/** The closed part over the glass; it keeps its height. */
const overGlass = (u: UnitValues) => u.heightMm - u.baseHeightMm - u.glassHeightMm

export function sizeLimits(u: UnitValues, field: SizeField): [number, number] {
  const wide = (min: number, max: number): [number, number] => [Math.min(min, u[field]), Math.max(max, u[field])]
  if (field === 'widthMm') return wide(300, 4000)
  if (field === 'depthMm') return wide(200, 1500)
  const closed = Math.max(0, u.glassHeightMm > 0 ? overGlass(u) : 0) + MIN_GLASS_MM
  if (field === 'heightMm') return wide(u.baseHeightMm + closed, 3000)
  return wide(0, u.heightMm - closed)
}

/** The whole counter wider, higher, deeper, or on a higher base. The glass follows the height; even shelves stay even; narrower, what stands there closes up first. */
export function setSize(u: UnitValues, env: Env, field: SizeField, asked: number): Sized {
  const [min, max] = sizeLimits(u, field)
  const want = Math.min(max, Math.max(min, asked))
  const at = (from: UnitValues, value: number): UnitValues => {
    let next = { ...from, [field]: value }
    if (field === 'widthMm') return atWidth(from, next, env)
    if (field === 'depthMm') {
      next.shelfLooks = (from.shelfLooks ?? []).map((l) => (l.depthMm !== null && l.depthMm > fullDepth(next, env, l.shelf) - DEPTH_STEP_MM ? { ...l, depthMm: null } : l))
      return retidy(from, centreTrays(from, next, env), env)
    }
    if (from.glassHeightMm > 0) next.glassHeightMm = Math.max(0, next.heightMm - next.baseHeightMm - overGlass(from))
    if (isEven(from, env)) next = withShelves(next, evenHeights(next, shelvesOf(from).length, roomOf(next, env)))
    return retidy(from, next, env) // under a lower curve they stand closer to the middle
  }
  const s = lastFit(u, env, u[field], want, (value) => at(u, value))
  if (!s.why || want > u[field] || (field !== 'widthMm' && field !== 'depthMm')) return s
  // Which shelf holds it: the one that alone stops there too.
  const grounds = groundsOf(u, env).map((l) => l.shelf)
  const full = grounds.find((shelf) => {
    const alone = grounds.reduce((now, other) => (other === shelf ? now : clearShelf(now, other)), u)
    return onShelf(u, shelf).count > 0 && problems(alone, at(alone, Math.max(want, s.value - 10)), env).length > 0
  })
  return full === undefined ? s : { ...s, why: `${u.nicheMerges ? levelsNamed(sceneOf(u), env.glass).names[full] : full ? `Shelf ${full}` : 'The deck'} is too full for ${want} mm. The least is ${s.value} mm. Take something away.` }
}

/** Puts a shelf (1…) at this height above the base; never past the shelf below or above it. */
export function moveShelf(u: UnitValues, env: Env, shelf: number, heightMm: number): Sized {
  const heights = shelvesOf(u)
  const [low, high] = [(heights[shelf - 2] ?? 0) + MIN_GAP_MM, (heights[shelf] ?? roomOf(u, env)) - MIN_GAP_MM]
  return lastFit(u, env, heights[shelf - 1]!, Math.min(high, Math.max(low, Math.round(heightMm))), (h) => withShelves(u, heights.map((x, i) => (i === shelf - 1 ? h : x))))
}

/**
 * The space over a shelf, as people think of a shelf's height: the shelf above goes up or down; over the top shelf nothing can move, so
 * that shelf itself does. null = one open space, nothing to set.
 */
export function gapOf(u: UnitValues, env: Env, shelf: number): { value: number; min: number; max: number; set: (mm: number) => Sized } | null {
  const heights = shelvesOf(u)
  if (!heights.length) return null
  const ends = [0, ...heights, roomOf(u, env)]
  const top = shelf === heights.length
  const [low, high] = top ? [ends[shelf - 1]! + MIN_GAP_MM, ends[shelf + 1]!] : [ends[shelf]!, ends[shelf + 2]! - MIN_GAP_MM]
  const gap = ends[shelf + 1]! - ends[shelf]!
  // The number people see is the free height, as in the picture: the gap less the board.
  const clear = groundsOf(u, env).find((l) => l.shelf === shelf)?.clear
  const board = clear !== undefined && Number.isFinite(clear) ? gap - Math.round(clear) : 0
  const done = (s: Sized): Sized => ({ ...s, value: (top ? high - s.value : s.value - low) - board })
  return { value: gap - board, min: MIN_GAP_MM - board, max: high - low - board, set: (mm) => done(top ? moveShelf(u, env, shelf, high - mm - board) : moveShelf(u, env, shelf + 1, low + mm + board)) }
}

// ----- One shelf's own look -----

const PLAIN_LOOK = { backPanel: 'None', backColourId: null, backdropId: null, lit: null, depthMm: null } as const
export const lookOf = (u: UnitValues, shelf: number): ShelfLook => u.shelfLooks?.find((l) => l.shelf === shelf) ?? { shelf, ...PLAIN_LOOK }
export function withLook(u: UnitValues, shelf: number, change: Partial<ShelfLook>): UnitValues {
  const next = { ...lookOf(u, shelf), ...change }
  const plain = Object.entries(PLAIN_LOOK).every(([k, v]) => next[k as keyof typeof PLAIN_LOOK] === v)
  return { ...u, shelfLooks: [...(u.shelfLooks ?? []).filter((l) => l.shelf !== shelf), ...(plain ? [] : [next])].sort((a, b) => a.shelf - b.shelf) }
}
/** The look, when what stands there still fits (a standing panel takes 30 mm of the depth). `hits` = what stands in its way; `ahead` = the look with them moved forward. */
export function setLook(u: UnitValues, env: Env, shelf: number, change: Partial<ShelfLook>): Result & { hits?: GroupHit[]; ahead?: UnitValues | null } {
  const look = withLook(u, shelf, change)
  const next = checked(u, retidy(u, look, env), env)
  if (next.unit) return next
  const { unit, hits, byHand } = forward(u, look, env, shelf)
  if (!hits.length) return next
  return unit && !byHand ? { unit } : { why: next.why, hits, ahead: unit }
}

/** One step of the slider: nearer than this to the full depth is the full depth, which then follows the counter. */
const DEPTH_STEP_MM = 10
/** How deep a shelf is when it has no depth of its own. */
export function fullDepth(u: UnitValues, env: Pick<Env, 'glass'>, shelf: number): number {
  const l = groundsOf({ ...u, shelfLooks: [] }, env).find((x) => x.shelf === shelf)
  return l ? Math.floor(l.z1 - l.z0) : u.depthMm - PANEL
}
export const shelfDepth = (u: UnitValues, env: Pick<Env, 'glass'>, shelf: number) => Math.min(lookOf(u, shelf).depthMm ?? Infinity, fullDepth(u, env, shelf))
export const MIN_SHELF_DEPTH_MM = 100
export function setShelfDepth(u: UnitValues, env: Env, shelf: number, want: number): Sized {
  const full = fullDepth(u, env, shelf)
  const whole = (mm: number) => mm > full - DEPTH_STEP_MM
  const s = lastFit(u, env, shelfDepth(u, env, shelf), Math.min(full, Math.max(MIN_SHELF_DEPTH_MM, want)), (mm) => retidy(u, withLook(u, shelf, { depthMm: whole(mm) ? null : mm }), env))
  return whole(s.value) ? { ...s, value: full } : s
}

// ----- Everything on a shelf: empty it, copy it -----

export type Things = Pick<UnitValues, 'bases' | 'trays' | 'placements'> & {
  /** The middle across of where they stood (mm, unit frame): placed by hand, they stand the same way round the middle of where they go. */
  middle?: number
}

/** The boxes of a niche counter, as one reads them; [] for anything else. */
export const boxesIn = (u: UnitValues): NicheBox[] => (u.nicheMerges ? nicheBoxes(sceneOf(u), 'Front') : [])
/** Shelves lie one above the other; boxes beside each other too. */
const middleOf = (u: UnitValues, shelf: number) => { const b = boxesIn(u).find((x) => x.shelf === shelf); return b ? (b.x0 + b.x1) / 2 : 0 }

/** The things on a shelf on their own, their bases numbered from 1; `only` = just this base (0…) with everything on it. */
export function lift(u: UnitValues, shelf: number, only?: number): Things {
  const inSet = (i: number) => (only === undefined ? shelfOf(u.bases, i) === shelf : i === only || u.bases[i]!.onBase === only + 1)
  const mine = u.bases.flatMap((_, i) => (inSet(i) ? [i] : []))
  const to = (no: number | undefined) => (no ? mine.indexOf(no - 1) + 1 : 0)
  const part = <T extends { shelf?: number; onBase?: number }>(list: T[]) => list
    .filter((x) => (x.onBase ? mine.includes(x.onBase - 1) : only === undefined && groundShelf(x, u.bases) === shelf)).map((x) => ({ ...x, onBase: to(x.onBase) }))
  return structuredClone({ bases: mine.map((i) => ({ ...u.bases[i]!, onBase: to(u.bases[i]!.onBase) })), trays: part(u.trays), placements: part(u.placements), middle: middleOf(u, shelf) })
}

/** Takes everything off a shelf; the bases that stay keep their things. Its backdrop and colours stay. */
export function clearShelf(u: UnitValues, shelf: number): UnitValues {
  const stays = u.bases.flatMap((_, i) => (shelfOf(u.bases, i) === shelf ? [] : [i]))
  const to = (no: number | undefined) => (no ? stays.indexOf(no - 1) + 1 : 0)
  const rest = <T extends { shelf?: number; onBase?: number }>(list: T[]) => list.filter((x) => groundShelf(x, u.bases) !== shelf).map((x) => (x.onBase ? { ...x, onBase: to(x.onBase) } : x))
  return { ...u, bases: stays.map((i) => ({ ...u.bases[i]!, onBase: to(u.bases[i]!.onBase) })), trays: rest(u.trays), placements: rest(u.placements) }
}

const append = (u: UnitValues, shelf: number, set: Things): UnitValues => {
  const from = u.bases.length
  const there = <T extends { shelf?: number; onBase?: number }>(x: T): T => (x.onBase ? { ...x, onBase: x.onBase + from } : { ...x, shelf })
  return { ...u, bases: [...u.bases, ...set.bases.map(there)], trays: [...u.trays, ...set.trays.map(there)], placements: [...u.placements, ...set.placements.map(there)] }
}

/** Props of two rows on a shelf standing in each other (the checks look at props against everything else only). */
function propsTouch(u: UnitValues, { glass, props }: Env, shelf: number): boolean {
  const rows = u.placements.map((p) => footprints({ ...sceneOf(u), placements: [p] }, glass, props).filter((f) => f.kind === 'prop' && f.surface === `s${shelf}`))
  return rows.some((a, i) => rows.slice(i + 1).some((b) => a.some((p) => b.some((q) => overlap(p, q)))))
}

/** Puts things on a shelf: exactly as they stood when that fits, else one by one wherever there is room. `left` = what found none. */
export function put(u: UnitValues, env: Env, shelf: number, given: Things): { unit: UnitValues; left: Lost[] } {
  const { glass, props } = env
  const by = Math.round(middleOf(u, shelf) - (given.middle ?? middleOf(u, shelf)))
  const along = <T extends { positions?: PiecePosition[] | null }>(x: T): T => (by && x.positions ? { ...x, positions: shiftPieces(x.positions, by, 0) } : x)
  const set: Things = { ...given, trays: given.trays.map(along), placements: given.placements.map(along) }
  const whole = append(u, shelf, set)
  // Onto a row it must hang: one line at the back, neither turned nor on a step.
  const hang = groundsOf(u, env).find((l) => l.shelf === shelf && l.hang)
  const hangs = !!hang && set.placements.every((p) => (p.positions ?? []).every((q) => !q.turn && !q.raiseMm && q.z === Math.round(hang.z0 + (props.find((x) => x.id === p.propId)?.widthMm ?? 0) / 2)))
  if (hang) return hangs && !set.bases.length && !set.trays.length && tooMany(whole) === null && !propsTouch(whole, env, shelf) && !problems(u, whole, env).length ? { unit: whole, left: [] } : hangUp(u, env, shelf, set)
  if (tooMany(whole) === null && !propsTouch(whole, env, shelf) && !problems(u, whole, env).length) return { unit: whole, left: [] }
  let now = pinBases(u, env, shelf)
  const left: Lost[] = []
  const lose = (trays: Things['trays']) => trays.forEach((t) => left.push({ kind: 'tray', id: t.trayTypeId ?? null, n: t.count }))
  const loose: Placement[] = set.placements.filter((p) => !p.onBase)
  const trays = set.trays.filter((t) => !t.onBase)
  set.bases.forEach((b, i) => {
    if (b.onBase) return
    const group = lift({ ...u, ...set }, 0, i)
    for (const things of [group, { ...group, trays: [], placements: [] }]) {
      for (const fromLeftMm of [b.fromLeftMm ?? null, null, ...freePlaces(sceneOf(now), glass, props, { shelf }, b.widthMm)]) {
        const moved = { ...things, bases: things.bases.map((x, k) => (k === 0 ? { ...x, fromLeftMm } : x)), trays: things.trays.map((t) => ({ ...t, positions: null })), placements: things.placements.map((p) => ({ ...p, positions: null })) }
        const next = append(now, shelf, moved)
        if (tooMany(next) !== null || problems(now, next, env).length) continue
        now = next
        if (things !== group) { loose.push(...group.placements); lose(group.trays) } // only the bases fitted
        return
      }
    }
    group.bases.forEach((x) => left.push({ kind: 'base', id: x.baseTypeId ?? null, n: 1 }))
    lose(group.trays)
    loose.push(...group.placements)
  })
  for (const t of trays) {
    const list = append(now, shelf, { bases: [], trays: [t], placements: [] })
    const k = list.trays.length - 1
    const at = trayOnLevel(sceneOf(list), glass, props, k, { shelf })
    const next = at ? { ...list, trays: list.trays.map((x, i) => (i === k ? { ...x, ...at, positions: null } : x)) } : list
    if (tooMany(next) !== null || problems(now, next, env).length) lose([t])
    else now = next
  }
  const last = addEach(now, env, shelf, loose)
  return { unit: last.unit, left: [...left, ...last.left] }
}
/** One by one, tidily, as many as fit. */
function addEach(u: UnitValues, env: Env, shelf: number, props: Placement[]): { unit: UnitValues; left: Lost[] } {
  const left: Lost[] = []
  let now = u
  for (const p of props) {
    for (let k = 0; k < p.quantity; k++) {
      const next = addLike(now, env, shelf, p)
      if (!next.unit) { left.push({ kind: 'prop', id: p.propId, n: p.quantity - k }); break }
      now = next.unit
    }
  }
  return { unit: now, left }
}
/** In a row only props hang: bases and trays stay behind. */
function hangUp(u: UnitValues, env: Env, shelf: number, set: Things): { unit: UnitValues; left: Lost[] } {
  const done = addEach(u, env, shelf, set.placements)
  return { unit: done.unit, left: [...lostOf({ ...set, placements: [] }), ...done.left] }
}

/** The server's limits for one unit. */
export const tooMany = (u: UnitValues): string | null =>
  (u.bases.length > MAX_BASES ? `A counter holds at most ${MAX_BASES} bases.` : u.trays.length > MAX_TRAY_GROUPS ? `A counter holds at most ${MAX_TRAY_GROUPS} trays.` : u.placements.length > 120 ? 'A counter holds at most 120 groups of props.' : null)

/** Bases that are spread evenly over this shelf are held where they stand, so they do not slide into their neighbours when one is added. */
export function pinBases(u: UnitValues, { glass }: Pick<Env, 'glass'>, shelf: number): UnitValues {
  const scene = sceneOf(u)
  const [bases, tiers] = [scene.bases ?? [], baseTiers(scene, glass, scene.bases ?? [])]
  return { ...u, bases: u.bases.map((b, i) => (!b.onBase && b.fromLeftMm == null && shelfOf(bases, i) === shelf && tiers.some((t) => t.baseNo === i + 1) ? { ...b, fromLeftMm: fromLeftOf(scene, glass, bases, i) } : b)) }
}

/** One shelf's things, backdrop, colours and light onto other shelves; what stood there goes. Each shelf keeps its own depth. */
export function copyShelf(u: UnitValues, env: Env, from: number, to: number[]): { unit: UnitValues; left: { shelf: number; things: Lost[] }[] } {
  const fresh = <T extends { id: number | null }>(x: T): T => ({ ...x, id: null }) // two rows with one id would be saved as one
  const set = lift(u, from)
  const copy = { ...set, bases: set.bases.map(fresh), trays: set.trays.map(fresh), placements: set.placements.map(fresh) }
  const left: { shelf: number; things: Lost[] }[] = []
  const unit = to.filter((s) => s !== from).reduce((now, shelf) => {
    const dressed = withLook(clearShelf(now, shelf), shelf, { ...lookOf(u, from), shelf, depthMm: lookOf(now, shelf).depthMm })
    const done = put(dressed, env, shelf, copy)
    if (done.left.length) left.push({ shelf, things: done.left })
    const style = stoodTidy(u, env, from)
    return style ? tidyAgain(done.unit, env, shelf, style) : done.unit
  }, u)
  return { unit, left }
}

// ----- Niche: its shape and its height on the wall; the boxes of a case (tasks K.2b, K.5) -----

const PILL = 1.5
/** Another shape: what stands there stays, closer to the middle where the curve asks for it; `left` = what the new shape has no room for. A square pill looks like a circle: nobody touched the size (`start`) yet? Then it gets higher, and back again for another shape. */
export function setShape(was: UnitValues, env: Env, topShape: UnitValues['topShape'], start?: { widthMm: number; heightMm: number }): { unit: UnitValues; left: Lost[] } {
  const high = start && start.widthMm === start.heightMm ? start.heightMm * PILL : 0
  const [from, to] = topShape === 'Pill' ? [start?.heightMm, high] : was.topShape === 'Pill' ? [high, start?.heightMm] : []
  const u = high && to && was.widthMm === start!.widthMm && was.heightMm === from ? setSize(was, env, 'heightMm', to).unit : was
  const shaped = retidy(u, { ...u, topShape }, env)
  if (!problems(u, shaped, env).length) return { unit: shaped, left: [] }
  return put({ ...clearShelf(u, 0), topShape }, env, 0, lift(u, 0))
}

const boxAt = (u: UnitValues, shelf: number) => boxesIn(u).find((b) => b.shelf === shelf)
/** Things of box `from` put in box `to` of another arrangement; what stood tidily stands tidily again. */
function rehouse(old: UnitValues, now: UnitValues, env: Env, from: number, to: number, stay = false) {
  const set = lift(old, from)
  const [a, b] = [boxAt(old, from), boxAt(now, to)]
  if (stay && a && b) { // exactly where they were, though the box starts somewhere else now
    const by = Math.round(a.x0 - b.x0)
    const shift = <T extends { onBase?: number; fromLeftMm?: number | null }>(x: T): T => (x.onBase || x.fromLeftMm == null ? x : { ...x, fromLeftMm: x.fromLeftMm + by })
    set.bases = set.bases.map(shift)
    set.trays = set.trays.map(shift)
    set.middle = (b.x0 + b.x1) / 2
  }
  const done = put(now, env, to, set)
  const style = !stay && stoodTidy(old, env, from) // merging tidies once, at its end: what was placed by hand in another box must not move
  return style ? { ...done, unit: tidyAgain(done.unit, env, to, style) } : done
}

/** The backdrop colour all these levels have; undefined when they differ. */
export function backColourOf(u: UnitValues, shelves: number[]): number | null | undefined {
  const [first, ...rest] = shelves.map((s) => lookOf(u, s).backColourId)
  return rest.every((id) => id === first) ? (first ?? null) : undefined
}
/** One backdrop colour on every level at once; pictures, panels, lights and depths stay. A colour hides a mirror, so the mirror goes. */
export const withBackColour = (u: UnitValues, shelves: number[], backColourId: number | null): UnitValues =>
  shelves.reduce((x, s) => withLook(x, s, { backColourId }), { ...u, mirrorBack: u.mirrorBack && backColourId === null })

/** So many boxes across and up. A new column comes at the right, a new row on top; things, looks and joined boxes stay at their place. `left` = what goes with a box, or does not fit in a smaller one; `housed` = the same with the things of a box that goes put in an empty one. */
export function setGrid(u: UnitValues, env: Env, nichesAcross: number, nichesDown: number): { unit?: undefined; left?: undefined; why: string } | { unit: UnitValues; left: Lost[]; housed?: { unit: UnitValues; left: Lost[] }; why?: undefined } {
  if (nichesAcross * nichesDown < 2) return { why: 'A case has at least 2 boxes.' }
  if (Math.max(nichesAcross, nichesDown) > MAX_NICHES) return { why: `At most ${MAX_NICHES} boxes side by side.` }
  const nicheMerges = (u.nicheMerges ?? []).map((m) => ({ ...m, rows: Math.min(m.rows, nichesDown - m.row), columns: Math.min(m.columns, nichesAcross - m.column) })).filter((m) => m.rows > 0 && m.columns > 0 && m.rows * m.columns > 1)
  let now: UnitValues = { ...u, nichesAcross, nichesDown, nicheMerges, bases: [], trays: [], placements: [], shelfLooks: [] }
  const why = shapeProblems(now, env).find((p) => !shapeProblems(u, env).includes(p))
  if (why) return { why }
  const left: Lost[] = []
  const homeless: number[] = []
  for (const b of boxesIn(u)) {
    const to = b.row * nichesAcross + b.column
    if (b.column < nichesAcross && b.row < nichesDown) {
      now = withLook(now, to, { ...lookOf(u, b.shelf), shelf: to })
      const done = rehouse(u, now, env, b.shelf, to)
      now = done.unit
      left.push(...done.left)
    } else if (onShelf(u, b.shelf).count) homeless.push(b.shelf)
  }
  const gone = homeless.flatMap((s) => lostOf(lift(u, s)))
  // The empty box that takes most of it.
  const housed = homeless.reduce((so, from) => {
    const empty = boxesIn(so.unit).filter((b) => !onShelf(so.unit, b.shelf).count).map((b) => rehouse(u, so.unit, env, from, b.shelf))
    const best = empty.sort((a, b) => howMany(a.left) - howMany(b.left))[0]
    return best ? { unit: best.unit, left: [...so.left, ...best.left] } : { ...so, left: [...so.left, ...lostOf(lift(u, from))] }
  }, { unit: now, left })
  return { unit: now, left: [...left, ...gone], ...(howMany(housed.left) < howMany(left) + howMany(gone) ? { housed } : {}) }
}
export const howMany = (left: Lost[]) => left.reduce((n, l) => n + l.n, 0)
const lostOf = (set: Things): Lost[] => [
  ...set.bases.map((b): Lost => ({ kind: 'base', id: b.baseTypeId ?? null, n: 1 })), ...set.trays.map((t): Lost => ({ kind: 'tray', id: t.trayTypeId ?? null, n: t.count })), ...set.placements.map((p): Lost => ({ kind: 'prop', id: p.propId, n: p.quantity })),
]

/** Boxes that lie together become one. What stood tidily is spread over it; what was placed by hand stays where it stood. `shelf` = the new box. */
export function joinThese(u: UnitValues, env: Env, shelves: number[]): { unit: UnitValues; left: Lost[]; shelf: number; why?: undefined } | { unit?: undefined; why: string } {
  const nicheMerges = joinBoxes(sceneOf(u), env.glass, shelves)
  if (!nicheMerges) return { why: 'Together they must make one square or oblong box.' }
  const { row, column } = nicheMerges.at(-1)!
  const shelf = row * u.nichesAcross + column
  const look = shelves.map((s) => u.shelfLooks?.find((l) => l.shelf === s)).find(Boolean)
  let now = shelves.reduce<UnitValues>((x, s) => withLook(clearShelf(x, s), s, PLAIN_LOOK), { ...u, nicheMerges })
  if (look) now = withLook(now, shelf, { ...look, shelf })
  const left: Lost[] = []
  for (const s of shelves) {
    const done = rehouse(u, now, env, s, shelf, true)
    now = done.unit
    left.push(...done.left)
  }
  return { unit: shelves.every((s) => stoodTidy(u, env, s)) ? tidyAgain(now, env, shelf, 'wide') : now, left, shelf }
}

/** A joined box back in its single boxes. Its things go in the left one, as many as fit, or go with it. */
export function splitBox(u: UnitValues, env: Env, shelf: number, things: 'left' | 'remove'): { unit: UnitValues; left: Lost[] } {
  const b = boxAt(u, shelf)
  if (!b) return { unit: u, left: [] }
  const bare = { ...clearShelf(u, shelf), nicheMerges: (u.nicheMerges ?? []).filter((m) => m.row !== b.row || m.column !== b.column) }
  return things === 'left' ? rehouse(u, bare, env, shelf, shelf) : { unit: bare, left: [] }
}

// ----- Words -----

/** Shelf 1 is the bottom of the cabinet; a counter that is one glass box has its Glass top. */
export const levelName = (shelf: number, levels: number, glass: GlassStyle) => (levels <= 1 && !isWallType(glass) ? 'Glass top' : `Shelf ${shelf + 1}`)

export interface Named {
  /** The levels in the order one goes through them: shelves and rows from the bottom, boxes as one reads. */
  order: number[]
  /** What people call each level, by its number. */
  names: Record<number, string>
  /** What the whole is called: "Back to the counter". */
  whole: 'counter' | 'board' | 'niche' | 'niche counter'
}
export function levelsNamed(u: SceneUnit, glass: GlassStyle): Named {
  const boxes = nicheBoxes(u, glass)
  if (boxes.length) return { whole: 'niche counter', order: boxes.map((b) => b.shelf), names: Object.fromEntries(boxes.map((b) => [b.shelf, `Box ${b.no}`])) }
  const levels = levelsToOpen(u, glass)
  const named = (whole: Named['whole'], name: (l: Level) => string): Named => ({ whole, order: levels.map((l) => l.shelf), names: Object.fromEntries(levels.map((l) => [l.shelf, name(l)])) })
  if ((u.railGapMm ?? 0) > 0) return named('board', (l) => (l.shelf ? `Row ${l.shelf}` : 'Flat part'))
  return isNiche(u, glass) ? named('niche', () => 'Niche') : named('counter', (l) => levelName(l.shelf, levels.length, glass))
}
/** "this shelf", "this row": what kind of level it is, in one word, from its name. */
export function wordOf(name: string | undefined): 'shelf' | 'row' | 'flat part' | 'glass top' | 'box' | 'niche' {
  return name === 'Glass top' ? 'glass top' : /^Row/.test(name ?? '') ? 'row' : /^Box/.test(name ?? '') ? 'box' : name === 'Niche' ? 'niche' : name === 'Flat part' ? 'flat part' : 'shelf'
}
export const isInside = (name: string | undefined) => ['box', 'niche'].includes(wordOf(name))
/** "this shelf", "the glass top": there is only one of those. */
export const thisOne = (name: string | undefined) => `${['flat part', 'glass top'].includes(wordOf(name)) ? 'the' : 'this'} ${wordOf(name)}`
export const title = (text: string) => text[0]!.toUpperCase() + text.slice(1)
/** "on this shelf", "in this box", "under the glass". */
export const here = (name: string | undefined) => (name === 'Glass top' ? 'under the glass' : `${isInside(name) ? 'in' : 'on'} ${thisOne(name)}`)

/** The checks' own words ("Too tall for Shelf 1: 550 mm", "the deck") as people see the counter: its shelf names and their unit of length. */
export function peopleText(text: string, u: UnitValues, env: Env, unit: LengthUnit): string {
  const { names } = levelsNamed(sceneOf(u), env.glass)
  const tall = /^(?:.*: )?Too tall for (.+?): (\d+) mm(?:[^,]*), room for (\d+) mm/.exec(text)
  const prop = tall && u.placements.map((p) => env.props.find((x) => x.id === p.propId)).find((x) => x?.heightMm === Number(tall[2]))
  if (tall && prop) return `${prop.productName} needs ${formatLength(Number(tall[2]), unit)}. There is ${formatLength(Number(tall[3]), unit)} on ${peopleText(tall[1]!, u, env, unit)}.`
  return text
    .replace(/\bShelf (\d+)\b/gi, (_, n: string) => names[Number(n)] ?? `Shelf ${Number(n) + 1}`)
    .replace(/\b(?:the )?deck\b/gi, names[0] ?? 'Shelf 1')
    .replace(/ \(From left, the margins or the elevation\)/g, '')
    .replace(/ stand off /g, ' do not fit on ').replace(/ runs past /g, ' does not fit on ').replace(/ overlap(: move one)?\./g, ' do not fit beside each other.').replace(/it would stick out/g, 'it does not fit')
    .replace(/(\d+) mm\b/g, (_, n: string) => formatLength(Number(n), unit))
}
