import type { UseFormReturn } from 'react-hook-form'
import { unitAt } from './props/copyProps'
import type { GroupHit } from './scene/drag'
import type { useToast } from '../../shared/ui'
import type { SiteDesignValues, UnitValues } from './siteDesignSchema'

/**
 * Task F.32: where the unit with this code is now. A message's Undo may be tapped after units before it were removed or
 * added, so its old place in the list can hold another unit. Null = it is gone.
 */
export const unitByCode = (form: UseFormReturn<SiteDesignValues>, was: GroupHit['unit'], code: string | null) => findUnit(form.getValues(), was, code)

export function findUnit(v: SiteDesignValues, was: GroupHit['unit'], code: string | null): GroupHit['unit'] | null {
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

/** The same for a wall (its saved id, else its name): walls may have been removed or moved since. -1 = it is gone. */
export function wallNow(form: UseFormReturn<SiteDesignValues>, index: number, was: { id: number | null; name: string }): number {
  const walls = form.getValues('walls')
  const same = (w: { id: number | null; name: string } | undefined) => !!w && (was.id && w.id ? w.id === was.id : !!was.name && w.name === was.name)
  return same(walls[index]) ? index : walls.findIndex(same)
}

/** Task F.33: Undo for a change on several units: each gets its old parts back wherever it is now, and one that is gone is named. */
export function putBackOnUnits(form: UseFormReturn<SiteDesignValues>, toast: ReturnType<typeof useToast>, before: { path: GroupHit['unit']; code: string; old: Partial<UnitValues> }[]) {
  const gone: string[] = []
  for (const { path, code, old } of before) {
    const now = unitByCode(form, path, code)
    if (!now) gone.push(code || 'A unit')
    else for (const [part, value] of Object.entries(old)) form.setValue(`${now}.${part}` as `freeUnits.0.placements`, value as never, { shouldDirty: true })
  }
  if (gone.length) toast({ tone: 'error', title: `Not put back on ${gone.join(', ')}`, description: 'No longer in the design.' })
}
