import { useRef } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { useToast } from '../../shared/ui'
import { planUnits, slideWallUnit, snap, turn } from './plan/units'
import { duplicateUnit } from './duplicateUnit'
import { removeUnit } from './removeUnit'
import { unitByCode } from './unitByCode'
import type { Library } from './scene/look'
import type { GroupHit } from './scene/drag'
import { numeric, type SiteDesignValues } from './siteDesignSchema'
import type { UnitTypeOption } from './siteDesignsApi'

type UnitPath = GroupHit['unit']

/** What the editor's 3D view may do with a whole unit (task F.30). */
export interface UnitMoves {
  start: (unit: UnitPath) => void
  /** The unit dragged this far from where the drag began: mm on the floor for a free-standing one, along its wall (dx) for a wall unit. */
  moveBy: (unit: UnitPath, dxMm: number, dyMm: number) => void
  end: (unit: UnitPath) => void
  /** A second finger came down (a pinch): the unit goes back to where the drag began. */
  cancel: (unit: UnitPath) => void
  turnBy: (unit: UnitPath, degrees: number) => void
  /** The copy's path and code, or null when there was no room. */
  duplicate: (unit: UnitPath) => { unit: UnitPath; code: string | null } | null
  remove: (unit: UnitPath) => void
}

/** "walls.1.units.3" → wall 1, index 3; "freeUnits.2" → wall -1, index 2. */
export const refOf = (path: UnitPath) => {
  const n = path.split('.').map(Number)
  return path.startsWith('walls') ? { wall: n[1]!, index: n[3]! } : { wall: -1, index: n[1]! }
}
export const pathOf = ({ wall, index }: { wall: number; index: number }): UnitPath => (wall < 0 ? `freeUnits.${index}` : `walls.${wall}.units.${index}`)

/** A drag in 3D is pulled to a wall end, an opening or the next unit within this (the 2D plan uses a fingertip at its zoom). */
const MAGNET_3D_MM = 60

/**
 * Moving, turning, copying and removing a unit, shared by the 2D plan (task E.5) and the 3D view (task F.30): the same steps,
 * the same stops and the same Undo. Everything reads the form's latest values, because a drag steps faster than the page draws.
 */
export function useUnitMoves(form: UseFormReturn<SiteDesignValues>, unitTypes: UnitTypeOption[], props: Library['props'], check: () => boolean) {
  const toast = useToast()
  const placeOf = (path: UnitPath) => {
    const v = form.getValues(path)
    return { fromLeftMm: Number(v.fromLeftMm) || 0, xMm: Number(v.xMm) || 0, yMm: Number(v.yMm) || 0, rotationDegrees: Number(v.rotationDegrees) || 0 }
  }
  const before = useRef<ReturnType<typeof placeOf> | null>(null)
  const read = () => {
    const v = form.getValues()
    const walls = v.walls.map((w) => ({
      lengthMm: Number(w.lengthMm) || 0, cornerDegrees: Number(w.cornerDegrees) || 90, units: (w.units ?? []).map(numeric),
      openings: (w.openings ?? []).map((o) => ({ fromLeftMm: Number(o.fromLeftMm) || 0, widthMm: Number(o.widthMm) || 0, fromFloorMm: Number(o.fromFloorMm) || 0, heightMm: Number(o.heightMm) || null })),
    }))
    const free = v.freeUnits.map(numeric)
    return { walls, free, canPlace: planUnits(walls, free, unitTypes).canPlace }
  }

  const moveFree = (j: number, x: number, y: number) => {
    // Task E.5: never onto another unit; when the spot is taken, go as far as is free, else slide along the free direction.
    const { free, canPlace } = read()
    const u = free[j]!
    if (x === u.xMm && y === u.yMm) return
    const steps = Math.round(Math.hypot(x - u.xMm, y - u.yMm) / 10)
    const at = (k: number) => ({ xMm: snap(u.xMm + ((x - u.xMm) * k) / steps), yMm: snap(u.yMm + ((y - u.yMm) * k) / steps) })
    // A fast finger runs into another unit: stop at the last free 10 mm step on the way, so the counter ends up against it.
    const lastFree = () => { let [lo, hi] = [0, steps]; while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (canPlace(j, at(m))) lo = m; else hi = m - 1 } return lo > 0 ? at(lo) : undefined }
    const slide = () => [{ xMm: x, yMm: u.yMm }, { xMm: u.xMm, yMm: y }].find((c) => canPlace(j, c))
    const spot = canPlace(j, { xMm: x, yMm: y }) ? { xMm: x, yMm: y } : ((steps > 0 ? lastFree() : undefined) ?? slide())
    if (!spot) return
    form.setValue(`freeUnits.${j}.xMm`, spot.xMm, { shouldDirty: true })
    form.setValue(`freeUnits.${j}.yMm`, spot.yMm, { shouldDirty: true })
  }
  const moveWall = (i: number, j: number, wantedMm: number, magnetMm: number) => {
    const w = read().walls[i]!
    const from = slideWallUnit(w.lengthMm, w.openings, w.units, j, wantedMm, magnetMm)
    if (from !== w.units[j]!.fromLeftMm) form.setValue(`walls.${i}.units.${j}.fromLeftMm`, from, { shouldDirty: true })
  }
  const turnFree = (j: number, degrees: number) => {
    if (!read().canPlace(j, { rotationDegrees: degrees })) return false
    form.setValue(`freeUnits.${j}.rotationDegrees`, degrees, { shouldDirty: true })
    return true
  }
  const start = (path: UnitPath) => { before.current = placeOf(path) }
  const putBack = (path: UnitPath, was: ReturnType<typeof placeOf>) => {
    const keys = path.startsWith('free') ? (['xMm', 'yMm', 'rotationDegrees'] as const) : (['fromLeftMm'] as const)
    keys.forEach((k) => form.setValue(`${path}.${k}` as `freeUnits.${number}.${typeof k}`, was[k], { shouldDirty: true }))
  }
  const cancel = (path: UnitPath) => {
    if (before.current) putBack(path, before.current)
    before.current = null
  }
  /** Each drag or turn can be undone from the toast (only the place and angle go back). */
  const end = (path: UnitPath) => {
    const was = before.current
    if (!check()) return // task E.12: refused, so nothing to undo
    const now = placeOf(path)
    if (!was || (Object.keys(now) as (keyof typeof now)[]).every((k) => now[k] === was[k])) return
    const code = form.getValues(path).code
    toast({
      tone: 'info',
      title: `${code || 'Unit'} ${now.rotationDegrees !== was.rotationDegrees ? 'turned' : 'moved'}`,
      action: { label: 'Undo', onClick: () => { const at = unitByCode(form, path, code); if (at) putBack(at, was) } },
    })
  }

  const in3d: UnitMoves = {
    start,
    end,
    cancel,
    moveBy: (path, dx, dy) => {
      const [{ wall, index }, was] = [refOf(path), before.current]
      if (!was) return
      if (wall < 0) moveFree(index, snap(was.xMm + dx), snap(was.yMm + dy))
      else moveWall(wall, index, was.fromLeftMm + dx, MAGNET_3D_MM)
    },
    turnBy: (path, degrees) => {
      const { wall, index } = refOf(path)
      if (wall >= 0) return
      start(path)
      if (turnFree(index, turn(before.current!.rotationDegrees, degrees))) end(path)
      else toast({ tone: 'error', title: `${form.getValues(path).code || 'Unit'} not turned`, description: 'There is no room: it would overlap another unit. Move it first.' })
    },
    duplicate: (path) => {
      const copy = duplicateUnit(form, toast, unitTypes, props, refOf(path))
      return copy && { unit: pathOf(copy), code: form.getValues(pathOf(copy)).code || null }
    },
    remove: (path) => removeUnit(form, toast, refOf(path)),
  }
  return { moveFree, moveWall, turnFree, start, end, in3d }
}
