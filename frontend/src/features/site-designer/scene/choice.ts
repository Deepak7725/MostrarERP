import { propName } from '../props/props'
import { baseName } from './bases'
import type { GroupHit } from './drag'
import type { Library, SceneUnit } from './look'

/** What the person calls the prop, tray or base a hit means. */
export function thingName(hit: GroupHit, unit: SceneUnit, library: Library): string {
  if (hit.tray !== undefined) return library.trayTypes?.find((t) => t.id === unit.trays?.[hit.tray!]?.trayTypeId)?.name ?? `Trays ${hit.tray + 1}`
  if (hit.base !== undefined) return [baseName(unit.bases ?? [], hit.base), library.baseTypes?.find((t) => t.id === unit.bases?.[hit.base!]?.baseTypeId)?.name].filter(Boolean).join(' · ')
  return propName(library.props.find((x) => x.id === unit.placements[hit.placement ?? -1]?.propId))
}

/** Task F.41: what the 3D buttons act on. */
export interface Choice extends GroupHit {
  /** Picked in a list, not tapped in 3D: a finger does not drag it yet. */
  listed?: boolean
  /** The unit's rows of that kind when it was chosen; filled in at the next drawing. */
  rows?: string
}

/** The rows a chosen prop, tray or base is one of, and where each stands (the same prop is often on every shelf); '' for a whole unit. */
export const rowsOf = (hit: GroupHit, unit: SceneUnit | undefined) =>
  hit.placement !== undefined ? JSON.stringify(unit?.placements.map((p) => [p.propId, p.shelf, p.board, p.onBase ?? 0]))
    : hit.tray !== undefined ? JSON.stringify(unit?.trays?.map((t) => [t.trayTypeId ?? null, t.shelf ?? 0, t.onBase ?? 0]))
      : hit.base !== undefined ? JSON.stringify(unit?.bases?.map((b) => [b.baseTypeId ?? null, b.shelf ?? 0, b.onBase])) : ''

/**
 * The choice as it still holds: only on the unit that is picked, and gone once rows came or went, because its number may mean
 * another row by now. The same object when nothing changed.
 */
export function keptChoice(choice: Choice | null, picked: GroupHit['unit'] | null | undefined, unit: SceneUnit | undefined): Choice | null {
  if (!choice || choice.unit !== picked || !unit) return null
  const rows = rowsOf(choice, unit) ?? ''
  if (choice.rows === undefined) return { ...choice, rows }
  return choice.rows === rows ? choice : null
}
