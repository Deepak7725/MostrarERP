// Task F.17 (owner, 21 Dec 2026): "Same props on…" copies one unit's props to other units, each through the E.12 guard.
import type { SiteDesignValues, UnitValues } from '../siteDesignSchema'
import type { UnitPath } from './props'

/** The unit at a form path ("walls.1.units.3" or "freeUnits.0"). */
export function unitAt(v: SiteDesignValues, path: UnitPath): UnitValues | undefined {
  const n = path.split('.').map(Number)
  return path.startsWith('walls') ? v.walls?.[n[1]!]?.units?.[n[3]!] : v.freeUnits?.[n[1]!]
}

export interface CopyResult {
  values: SiteDesignValues
  took: UnitPath[]
  noRoom: UnitPath[]
}

/**
 * Copies `from`'s props (and, when asked, its trays and bases) onto each `to` unit, replacing what was there. A unit whose copy
 * brings a new stick-out problem (`problems`, the E.12 check) is left as it was and listed in noRoom.
 */
export function copyProps(values: SiteDesignValues, from: UnitPath, to: UnitPath[], withTraysAndBases: boolean,
  problems: (v: SiteDesignValues) => string[]): CopyResult {
  const source = unitAt(values, from)
  let now = values
  const took: UnitPath[] = []
  const noRoom: UnitPath[] = []
  if (!source) return { values, took, noRoom }
  let known = new Set(problems(values))
  for (const path of to.filter((p) => p !== from)) {
    const next = structuredClone(now)
    const u = unitAt(next, path)
    if (!u) continue
    u.placements = source.placements.map((p) => ({ ...structuredClone(p), id: null }))
    if (withTraysAndBases) {
      u.trays = source.trays.map((t) => ({ ...structuredClone(t), id: null }))
      u.bases = source.bases.map((b) => ({ ...structuredClone(b), id: null }))
    }
    const after = problems(next)
    if (after.every((p) => known.has(p))) {
      now = next
      known = new Set(after)
      took.push(path)
    } else noRoom.push(path)
  }
  return { values: now, took, noRoom }
}
