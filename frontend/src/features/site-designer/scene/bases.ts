import type { GlassStyle } from '../../design-library/designLibraryApi'
import { levelsOf } from '../props/props'
import type { Point } from '../plan/plan'
import { outlineOf, type SceneUnitShape } from './geometry'

// Task E.8a (owner, 17 Dec 2026): bases and sub-bases on a unit's flat deck. Same rules as the server's ShopBase and
// DesignLayout.BaseTiers.

export const BASE_SHAPES = ['Rectangle', 'Rounded', 'Round', 'Oval', 'Hexagon'] as const
export type BaseShape = (typeof BASE_SHAPES)[number]
export const BASE_SHAPE_NAMES: Record<BaseShape, string> = { Rectangle: 'Rectangle', Rounded: 'Rounded corners', Round: 'Round', Oval: 'Oval', Hexagon: 'Hexagon' }

export const BASE_PRINTS = ['None', 'Top', 'Sides', 'TopAndSides'] as const
export type BasePrint = (typeof BASE_PRINTS)[number]
export const BASE_PRINT_NAMES: Record<BasePrint, string> = { None: 'No print', Top: 'On the top', Sides: 'On the sides', TopAndSides: 'Top and sides' }

export const [MAX_BASES, MIN_BASE_MM, MAX_BASE_MM, MIN_BASE_HEIGHT_MM, MAX_BASE_HEIGHT_MM, MAX_TIERS, MIN_STEP_MM, MAX_STEP_MM, DEFAULT_STEP_MM] =
  [20, 20, 3000, 10, 1000, 5, 10, 500, 40]
export const TOP_TOO_SMALL = 'The top tier would be too small: use fewer tiers or a smaller step.'

/** A base (or a sub-base: onBase = the number of the base it stands on, 1…; 0 = on the deck). */
export interface SceneBase {
  onBase: number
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
}

/** Why a unit cannot hold bases (null = it can): they need its flat, open deck (ShopBase.NotAllowedOn). */
export function basesNotAllowed(u: Pick<SceneUnitShape, 'deckStyle' | 'topShape' | 'boardCount' | 'nichesAcross' | 'nichesDown'>): string | null {
  if ((u.deckStyle ?? 'Flat') !== 'Flat') return 'Bases need a flat deck.'
  if (u.topShape === 'LShape') return 'An L counter cannot hold bases.'
  if ((u.nichesAcross ?? 1) * (u.nichesDown ?? 1) > 1) return 'A niche panel cannot hold bases.'
  if (u.boardCount > 0) return 'A unit holds boards or bases, not both: set the boards to 0.'
  return null
}

/** Width of a base's top tier. */
export const topWidth = (b: Pick<SceneBase, 'widthMm' | 'tiers' | 'stepMm'>) => b.widthMm - 2 * b.stepMm * (b.tiers - 1)

/** The top tier keeps at least 20 mm each way. */
export const topFits = (b: Pick<SceneBase, 'widthMm' | 'depthMm' | 'tiers' | 'stepMm'>) => Math.min(b.widthMm, b.depthMm) - 2 * b.stepMm * (b.tiers - 1) >= MIN_BASE_MM

/**
 * Bases spread evenly across the deck, sub-bases across the top tier of their base, each centred front to back; every
 * tier as its own block, lowest first. Bases wider than the room simply overlap (baseWarnings says so).
 */
export function baseTiers(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[]): BaseTier[] {
  const deck = levelsOf(u, glass)[0]
  if (!bases.length || !deck) return []
  const placed: { x: number; z: number; bottom: number }[] = []
  const tiers: BaseTier[] = []
  const spread = (onBase: number, x0: number, x1: number, z: number, bottom: number) => {
    const mine = bases.map((b, i) => ({ b, i })).filter(({ b }) => b.onBase === onBase)
    const gap = (x1 - x0 - mine.reduce((s, { b }) => s + b.widthMm, 0)) / (mine.length + 1)
    let at = x0 + gap
    for (const { b, i } of mine) {
      placed[i] = { x: at + b.widthMm / 2, z, bottom }
      at += b.widthMm + gap
      const each = b.heightMm / b.tiers
      for (let t = 0; t < b.tiers; t++) {
        tiers.push({ baseNo: i + 1, x: placed[i]!.x, z, bottom: bottom + t * each, widthMm: b.widthMm - 2 * b.stepMm * t, depthMm: b.depthMm - 2 * b.stepMm * t, heightMm: each, top: t === b.tiers - 1 })
      }
    }
  }
  spread(0, deck.x0, deck.x1, (deck.z0 + deck.z1) / 2, deck.y)
  bases.forEach((b, i) => {
    const p = placed[i]
    if (b.onBase === 0 && p) spread(i + 1, p.x - topWidth(b) / 2, p.x + topWidth(b) / 2, p.z, p.bottom + b.heightMm)
  })
  return tiers
}

/** Warnings for a unit's bases: more width than the deck (or the base below) has, deeper than it, or taller than the room above it. */
export function baseWarnings(u: SceneUnitShape, glass: GlassStyle, bases: SceneBase[]): string[] {
  const deck = levelsOf(u, glass)[0]
  if (!bases.length || !deck) return []
  const out: string[] = []
  const onDeck = bases.filter((b) => b.onBase === 0)
  const room = Math.round(deck.x1 - deck.x0)
  const need = onDeck.reduce((s, b) => s + b.widthMm, 0)
  if (need > room) out.push(`The bases need ${need} mm across; the deck has ${room} mm.`)
  if (onDeck.some((b) => b.depthMm > deck.z1 - deck.z0)) out.push(`A base is deeper than the deck (${Math.round(deck.z1 - deck.z0)} mm).`)
  bases.forEach((b, i) => {
    if (b.onBase !== 0) return
    const subs = bases.filter((s) => s.onBase === i + 1)
    if (subs.reduce((s, x) => s + x.widthMm, 0) > topWidth(b)) out.push(`The sub-bases on base ${i + 1} need more than its top (${topWidth(b)} mm).`)
    const tall = b.heightMm + Math.max(0, ...subs.map((x) => x.heightMm))
    if (Number.isFinite(deck.clear) && tall > deck.clear) out.push(`Base ${i + 1}${subs.length ? ' with its sub-bases' : ''} is ${tall} mm tall; the deck has ${Math.floor(deck.clear)} mm free.`)
  })
  return out
}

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
  let at = parent // index just after the parent…
  while (at < list.length && list[at]!.onBase === parent) at++ // …and its sub-bases
  const shifted = list.map((b) => (b.onBase > at ? { ...b, onBase: b.onBase + 1 } : b))
  return [...shifted.slice(0, at), { ...sub, onBase: parent }, ...shifted.slice(at)]
}

/** Removes base `index` (0…) and, for a base on the deck, its sub-bases; the rest keep pointing at their base. */
export function withoutBase<T extends Pick<SceneBase, 'onBase'>>(list: T[], index: number): T[] {
  const no = index + 1
  const gone = new Set(list.map((b, i) => (i === index || (list[index]?.onBase === 0 && b.onBase === no) ? i : -1)).filter((i) => i >= 0))
  const shift = (n: number) => n - [...gone].filter((i) => i + 1 < n).length
  return list.filter((_, i) => !gone.has(i)).map((b) => (b.onBase > 0 ? { ...b, onBase: shift(b.onBase) } : b))
}
