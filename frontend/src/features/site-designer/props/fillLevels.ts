// Task F.19 (owner, 21 Dec 2026): "Fill empty levels" puts one tidy row of a sensible prop on every empty level, each level
// through the E.12 stick-out guard. Plain functions so they can be tested.
import type { DesignProp, GlassStyle } from '../../design-library/designLibraryApi'
import { unitFromValues, type Library } from '../scene/look'
import { footprints, freeStretches, surfaceOf, type Footprint } from '../scene/overlaps'
import type { SiteDesignValues } from '../siteDesignSchema'
import { unitAt } from './copyProps'
import { newPropColour } from './newPropColour'
import { levelKey, levelsOf, oneRow, type Level, type UnitPath } from './props'

/** Automatic: levels at least this high get necks (showcase shelves, Dikko rows); lower ones (a counter's deck) small stands. */
export const NECK_CLEAR_MM = 250
export const AUTO_TALL = ['Necklace']
export const AUTO_LOW = ['Earring', 'Ring']

/** The level's widest free stretch beside trays, bases and boards (task F.16), with the margins that keep new props there. */
export function roomOn(level: Level, taken: Footprint[], glass: GlassStyle): Level & { marginLeftMm?: number; marginRightMm?: number } {
  const boxes = taken.filter((f) => f.surface === surfaceOf(level, glass) && f.owner !== `The props on ${level.label}`)
  if (!boxes.length) return level
  const [a, b] = freeStretches(boxes, level.x0, level.x1).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0] ?? [level.x1, level.x1]
  return { ...level, x0: a, x1: b, marginLeftMm: Math.round(a - level.x0), marginRightMm: Math.round(level.x1 - b) }
}

/**
 * The prop for an empty level: the unit type's prop type when set, else Automatic by the level's height; within the type the
 * tallest active prop that fits a row. Null = nothing fits.
 */
export function propFor(level: Level, props: DesignProp[], propTypes: { id: number; name: string }[], fillTypeId: number | null | undefined): DesignProp | null {
  const names = level.hang || level.clear >= NECK_CLEAR_MM ? AUTO_TALL : AUTO_LOW
  const typeIds = fillTypeId ? [fillTypeId] : names.map((n) => propTypes.find((t) => t.name.toLowerCase() === n.toLowerCase())?.id)
  for (const typeId of typeIds) {
    const fits = props.filter((p) => p.isActive && p.propTypeId === typeId && oneRow(level, p) > 0)
    if (fits.length) return fits.reduce((a, b) => ((b.heightMm ?? 0) > (a.heightMm ?? 0) ? b : a))
  }
  return null
}

export interface FillResult {
  values: SiteDesignValues
  /** Levels filled, and the units they are on. */
  filled: number
  units: UnitPath[]
  /** "C3 · Deck": empty levels left empty (no prop fits, or it would stick out). */
  leftEmpty: string[]
}

/** Fills every empty level of the given units; a level whose row brings a new stick-out problem stays empty. */
export function fillEmptyLevels(values: SiteDesignValues, paths: UnitPath[], unitTypes: { id: number; glass: GlassStyle; fillPropTypeId?: number | null }[],
  library: Pick<Library, 'props' | 'colours' | 'themes' | 'backdrops'>, propTypes: { id: number; name: string }[], problems: (v: SiteDesignValues) => string[]): FillResult {
  const { props } = library
  let now = values
  let known = new Set(problems(values))
  const units = new Set<UnitPath>()
  const leftEmpty: string[] = []
  let filled = 0
  for (const path of paths) {
    const unit = unitAt(now, path)
    if (!unit) continue
    const type = unitTypes.find((t) => t.id === Number(unit.unitTypeId))
    const glass = type?.glass ?? 'Front'
    const scene = unitFromValues(unit)
    const taken = footprints(scene, glass, props)
    const name = unit.code || unit.name || 'Unit'
    for (const level of levelsOf(scene, glass)) {
      if ((unit.placements ?? []).some((pl) => levelKey(pl) === levelKey(level))) continue
      const room = roomOn(level, taken, glass)
      const prop = propFor(room, props, propTypes, type?.fillPropTypeId)
      const next = structuredClone(now)
      const after = prop && (() => {
        unitAt(next, path)!.placements = [...(unitAt(next, path)!.placements ?? []), {
          id: null, propId: prop.id, shelf: level.shelf, board: level.board, onBase: level.onBase ?? 0, quantity: oneRow(room, prop), positions: null,
          bodyColourId: newPropColour(library, Number(values.themeId) || null, scene, glass, level), metalColourId: null, ...('marginLeftMm' in room ? { marginLeftMm: room.marginLeftMm, marginRightMm: room.marginRightMm } : {}),
        }]
        return problems(next)
      })()
      if (after && after.every((p) => known.has(p))) {
        now = next
        known = new Set(after)
        filled++
        units.add(path)
      } else leftEmpty.push(`${name} · ${level.label}`)
    }
  }
  return { values: now, filled, units: [...units], leftEmpty }
}
