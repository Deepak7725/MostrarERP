import { unitAt } from './props/copyProps'
import { unitChoices } from './props/props'
import type { GroupHit } from './scene/drag'
import type { SiteDesignValues } from './siteDesignSchema'

type UnitPath = GroupHit['unit']
interface Known { path: UnitPath; id: number | null; code: string }

/** Task F.41: the unit picked, with every unit as last seen: only that tells a renamed unit from a removed one. */
export interface PickedUnit {
  path: UnitPath
  units: Known[]
  /** Another number for each pick; the same while the unit is only followed to a new place. */
  pick: number
}

let picks = 0
const unitsOf = (v: SiteDesignValues): Known[] => unitChoices(v).map(({ path }) => {
  const u = unitAt(v, path)
  return { path, id: u?.id ?? null, code: u?.code ?? '' }
})
/** A save gives new units their id, so an id counts only when both have one. */
const same = (a: Known, b: Known) => (a.id && b.id ? a.id === b.id : a.code === b.code)

export const pickUnit = (v: SiteDesignValues, path: UnitPath): PickedUnit => ({ path, units: unitsOf(v), pick: ++picks })

/**
 * The picked unit after a change (the same object when nothing changed). It is followed when units before it come or go, and
 * when it is renamed. Null = it was removed, or it cannot be told from another one (no code, or a shared one): never the next one.
 */
export function followUnit(v: SiteDesignValues, picked: PickedUnit): PickedUnit | null {
  const units = unitsOf(v)
  const was = picked.units
  if (JSON.stringify(units) === JSON.stringify(was)) return picked
  const at = was.findIndex((u) => u.path === picked.path)
  const samePlaces = units.length === was.length && units.every((u, k) => u.path === was[k]!.path)
  const other = !!was[at]?.id && !!units[at]?.id && was[at].id !== units[at].id // someone else's version, with another unit in its place
  // One box changes at a time, so a single difference is a new name (or a save's id), not another unit.
  if (at >= 0 && samePlaces && !other && units.filter((u, k) => !same(u, was[k]!)).length <= 1) return { ...picked, units }
  const me = was[at]
  const now = me ? units.filter((u) => same(u, me)) : []
  return now.length === 1 && was.filter((u) => same(u, me!)).length === 1 ? { ...picked, path: now[0]!.path, units } : null
}
