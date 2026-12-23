import type { UseFormReturn } from 'react-hook-form'
import { unitAt } from './props/copyProps'
import type { GroupHit } from './scene/drag'
import type { SiteDesignValues } from './siteDesignSchema'

/**
 * Task F.32: where the unit with this code is now. A message's Undo may be tapped after units before it were removed or
 * added, so its old place in the list can hold another unit. Null = it is gone.
 */
export function unitByCode(form: UseFormReturn<SiteDesignValues>, was: GroupHit['unit'], code: string | null): GroupHit['unit'] | null {
  const v = form.getValues()
  const there = unitAt(v, was)
  if (there && (there.code || null) === (code || null)) return was
  if (!code) return null
  for (const [i, w] of v.walls.entries()) {
    const k = (w.units ?? []).findIndex((u) => u.code === code)
    if (k >= 0) return `walls.${i}.units.${k}`
  }
  const k = v.freeUnits.findIndex((u) => u.code === code)
  return k >= 0 ? `freeUnits.${k}` : null
}
