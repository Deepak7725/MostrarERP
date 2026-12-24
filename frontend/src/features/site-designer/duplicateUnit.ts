// Task F.4 (owner, 18 Dec 2026): the one Duplicate, used by the Units list (task D.22) and the 2D plan.
import type { UseFormReturn } from 'react-hook-form'
import type { useToast } from '../../shared/ui'
import { mm } from './plan/plan'
import { besideSpots, codeLetter, freeOnWall, freeSpot, nextCode, withGlass } from './plan/units'
import { fromValues } from './scene/look'
import { type SiteDesignValues, type UnitValues } from './siteDesignSchema'
import type { UnitTypeOption } from './siteDesignsApi'
import { unitByCode } from './unitByCode'
import type { UnitRef } from './UnitsPanel'

/** Task D.22: a copy of a unit (sizes, finishes, lights, props) as a new unit: no saved ids, its own code. */
export const copyUnit = (u: UnitValues, code: string, place: Partial<UnitValues>): UnitValues =>
  ({ ...structuredClone(u), id: null, code, placements: u.placements.map((p) => ({ ...structuredClone(p), id: null })), bases: u.bases.map((b) => ({ ...structuredClone(b), id: null })), trays: u.trays.map((t) => ({ ...structuredClone(t), id: null })), ...place })

/**
 * Task F.4: the one Duplicate, used by the Units list and the 2D plan. A wall unit's copy goes right after it, else to the
 * nearest free spot on its wall (freeOnWall); a free-standing one touching it (right, left, back, front), else to the nearest
 * free spot in the shop (freeSpot). The copy keeps the type, sizes, finishes, lights and props, with the next free code.
 * Returns where the copy went (null, with a message, when there is no room or `check`, the stick-out check, refuses it); the toast's Undo takes it back.
 */
export function duplicateUnit(form: UseFormReturn<SiteDesignValues>, toast: ReturnType<typeof useToast>, unitTypes: UnitTypeOption[],
  check: () => boolean, ref: UnitRef): UnitRef | null {
  const values = form.getValues()
  const free = ref.wall < 0
  const path = (free ? 'freeUnits' : `walls.${ref.wall}.units`) as 'freeUnits'
  const list = form.getValues(path) ?? []
  const u = list[ref.index]
  if (!u) return null
  const name = u.code || u.name
  const used = [...values.walls.flatMap((w) => w.units.map((x) => x.code)), ...values.freeUnits.map((x) => x.code)]
  const code = nextCode(codeLetter(unitTypes.find((t) => t.id === Number(u.unitTypeId))?.name ?? 'U'), used)
  const shop = fromValues(values)
  const others = withGlass(shop.freeUnits, unitTypes)
  let at: number
  let copy: UnitValues
  let where: string
  if (free) {
    const own = others[ref.index]!
    const beside = besideSpots(own).map((p) => ({ ...p, rotationDegrees: own.rotationDegrees }))
    const spot = freeSpot(shop.walls, others, own, beside)
    if (!spot) {
      toast({ tone: 'info', title: `No room for a copy of ${name}`, description: 'Move or remove a unit, then try again.' })
      return null
    }
    at = ref.index + 1
    copy = copyUnit(u, code, spot)
    where = beside.includes(spot) ? 'beside it' : 'in the nearest free spot'
  } else {
    const wall = shop.walls[ref.wall]!
    const own = wall.units[ref.index]!
    const from = freeOnWall(shop.walls, ref.wall, others, own, own)
    if (from === null) {
      toast({ tone: 'info', title: `No room on ${wall.name || `Wall ${ref.wall + 1}`} for a copy of ${name}` })
      return null
    }
    at = wall.units.findIndex((v) => v.fromLeftMm > from)
    if (at < 0) at = wall.units.length
    copy = copyUnit(u, code, { fromLeftMm: from })
    where = `at ${mm(from)} from the left`
  }
  form.setValue(path, [...list.slice(0, at), copy, ...list.slice(at)], { shouldDirty: true })
  if (!check()) return null // a copy of a unit with a problem of its own; the check says which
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
