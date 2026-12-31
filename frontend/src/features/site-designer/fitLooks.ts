import type { GlassStyle } from '../design-library/designLibraryApi'
import { unitLevels } from './props/props'
import { unitFromValues } from './scene/look'
import type { UnitValues } from './siteDesignSchema'

/**
 * A unit changed in the unit box: the look of a shelf that is gone goes too, and a shelf cannot stay deeper than its unit
 * (the server refuses both). `lost`: what a person would miss, in words.
 */
export function fitLooks(u: UnitValues, glass: GlassStyle): { unit: UnitValues; lost: string[] } {
  if (!u.shelfLooks?.length) return { unit: u, lost: [] }
  const levels = new Set(unitLevels(unitFromValues(u), glass).map((l) => l.shelf))
  const lost: string[] = []
  const shelfLooks = u.shelfLooks.flatMap((l) => {
    const name = !l.shelf ? 'the deck' : u.nicheMerges ? 'a box' : `shelf ${l.shelf}`
    if (!levels.has(l.shelf)) {
      const seen = [l.backPanel !== 'None' && 'standing panel', l.backColourId && 'back colour', l.backdropId && 'picture', l.lit !== null && 'light', l.depthMm && 'own depth'].filter(Boolean).join(', ')
      if (seen) lost.push(`${name[0]!.toUpperCase()}${name.slice(1)} is gone, and its ${seen} with it.`)
      return []
    }
    if (l.depthMm === null || l.depthMm <= Number(u.depthMm)) return [l]
    lost.push(`${name[0]!.toUpperCase()}${name.slice(1)} is now as deep as the unit.`)
    return [{ ...l, depthMm: null }]
  })
  return { unit: lost.length || shelfLooks.length < u.shelfLooks.length ? { ...u, shelfLooks } : u, lost }
}
