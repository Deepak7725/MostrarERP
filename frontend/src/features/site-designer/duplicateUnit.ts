// Task F.4 (owner, 18 Dec 2026): the one Duplicate, used by the Units list (task D.22) and the 2D plan.
import type { UseFormReturn } from 'react-hook-form'
import type { useToast } from '../../shared/ui'
import { mm, tracePlan } from './plan/plan'
import { besideSpots, codeLetter, duplicateAt, inShop, nextCode } from './plan/units'
import { fromValues, type Library } from './scene/look'
import { numeric, type SiteDesignValues, type UnitValues } from './siteDesignSchema'
import type { UnitTypeOption } from './siteDesignsApi'
import { shelfGone, stickOuts } from './stickOut'
import { unitByCode } from './unitByCode'
import type { UnitRef } from './UnitsPanel'

/** Task D.22: a copy of a unit (sizes, finishes, lights, props) as a new unit: no saved ids, its own code. */
export const copyUnit = (u: UnitValues, code: string, place: Partial<UnitValues>): UnitValues =>
  ({ ...structuredClone(u), id: null, code, placements: u.placements.map((p) => ({ ...structuredClone(p), id: null })), bases: u.bases.map((b) => ({ ...structuredClone(b), id: null })), trays: u.trays.map((t) => ({ ...structuredClone(t), id: null })), ...place })

/**
 * Task F.4: the one Duplicate, used by the Units list and the 2D plan. A wall unit's copy goes right after it, else into the
 * first gap on its wall that fits (duplicateAt); a free-standing one touching it (right, left, back, front) where nothing
 * sticks out (task E.12's check). The copy keeps the type, sizes, finishes, lights and props, with the next free code.
 * Returns where the copy went (null, with a message, when there is no room); the toast's Undo takes it back.
 */
export function duplicateUnit(form: UseFormReturn<SiteDesignValues>, toast: ReturnType<typeof useToast>, unitTypes: UnitTypeOption[],
  props: Library['props'], ref: UnitRef): UnitRef | null {
  const values = form.getValues()
  const free = ref.wall < 0
  const path = (free ? 'freeUnits' : `walls.${ref.wall}.units`) as 'freeUnits'
  const list = form.getValues(path) ?? []
  const u = list[ref.index]
  if (!u) return null
  const name = u.code || u.name
  const used = [...values.walls.flatMap((w) => w.units.map((x) => x.code)), ...values.freeUnits.map((x) => x.code)]
  const code = nextCode(codeLetter(unitTypes.find((t) => t.id === Number(u.unitTypeId))?.name ?? 'U'), used)
  let at: number
  let copy: UnitValues
  let where: string
  if (free) {
    // The first spot beside it that brings no new problem (overlap, through a wall); same rule the editor enforces after a tap.
    const shop = fromValues(values)
    const now = new Set(stickOuts(shop, unitTypes, props))
    // Task F.44: that check does not see a unit outside the shop. An original already outside may still be copied.
    const plan = tracePlan(shop.walls)
    const inside = (p: { xMm: number; yMm: number }) => inShop(plan, { x: p.xMm, y: p.yMm })
    const outside = !inside(numeric(u))
    const withCopy = (c: UnitValues) => ({ ...values, freeUnits: [...values.freeUnits.slice(0, ref.index + 1), c, ...values.freeUnits.slice(ref.index + 1)] })
    const spot = besideSpots(numeric(u)).filter((p) => outside || inside(p)).map((p) => copyUnit(u, code, p))
      .find((c) => stickOuts(fromValues(withCopy(c)), unitTypes, props).every((p) => now.has(p) || shelfGone(p))) // task F.36: a base whose shelf is gone is copied as it is
    if (!spot) {
      toast({ tone: 'info', title: `No room beside ${name} for a copy`, description: 'Move it away from the other units or walls, then try again.' })
      return null
    }
    at = ref.index + 1
    copy = spot
    where = 'beside it'
  } else {
    const wall = values.walls[ref.wall]!
    const openings = (wall.openings ?? []).map((o) => ({ fromLeftMm: Number(o.fromLeftMm) || 0, widthMm: Number(o.widthMm) || 0, fromFloorMm: Number(o.fromFloorMm) || 0, heightMm: Number(o.heightMm) || null }))
    const row = list.map(numeric)
    const from = duplicateAt(Number(wall.lengthMm) || 0, openings, row, ref.index)
    if (from === null) {
      toast({ tone: 'info', title: `No room on ${wall.name || `Wall ${ref.wall + 1}`} for a copy of ${name}` })
      return null
    }
    at = row.findIndex((v) => v.fromLeftMm > from)
    if (at < 0) at = row.length
    copy = copyUnit(u, code, { fromLeftMm: from })
    where = `at ${mm(from)} from the left`
  }
  form.setValue(path, [...list.slice(0, at), copy, ...list.slice(at)], { shouldDirty: true })
  toast({
    tone: 'info',
    title: `Copy ${code} of ${name} added ${where}`,
    action: { label: 'Undo', onClick: () => {
      const now = unitByCode(form, free ? `freeUnits.${at}` : `walls.${ref.wall}.units.${at}`, code)
      if (!now) return
      const its = now.slice(0, now.lastIndexOf('.')) as 'freeUnits'
      form.setValue(its, form.getValues(its).filter((x) => x.code !== code), { shouldDirty: true })
    } },
  })
  return { wall: ref.wall, index: at }
}
