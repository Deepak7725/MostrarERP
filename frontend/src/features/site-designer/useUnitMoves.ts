import { useRef } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { useToast } from '../../shared/ui'
import { formatLength, getLengthUnit } from '../../shared/length/lengthUnit'
import { planUnits, slideWallUnit, snap, turn } from './plan/units'
import { duplicateUnit } from './duplicateUnit'
import { removeUnit } from './removeUnit'
import { unitByCode } from './unitByCode'
import type { GroupHit } from './scene/drag'
import { startMove, unitMover, type Move } from './scene/landing'
import { fromValues, type SceneUnit } from './scene/look'
import { judgeOf } from './stickOut'
import { numeric, type SiteDesignValues } from './siteDesignSchema'
import type { UnitTypeOption } from './siteDesignsApi'

type UnitPath = GroupHit['unit']

/** What the editor's 3D view may do with a whole unit (task F.30). */
export interface UnitMoves {
  /** Task F.41: goes up each time a unit is picked in a list; the 3D buttons then act on the picked unit. */
  listed?: number
  /** Another number for each pick; the same when the picked unit only got another place in the lists: the 3D choice goes along. */
  pick?: number
  /** Task F.52: one drag, or one hold of an arrow: over the floor for a free-standing unit, along its wall for a wall unit. */
  begin: (unit: UnitPath) => Move | null
  turnBy: (unit: UnitPath, degrees: number) => void
  /** The copy's path and code, or null when there was no room. */
  duplicate: (unit: UnitPath) => { unit: UnitPath; code: string | null } | null
  remove: (unit: UnitPath) => void
  /** Task F.37: up (+) or down (-) the wall by this many mm; false = it stopped. liftStart and liftEnd go round one press, for one Undo. */
  liftStart: (unit: UnitPath) => void
  lift: (unit: UnitPath, byMm: number) => boolean
  liftEnd: () => void
}

/** "walls.1.units.3" → wall 1, index 3; "freeUnits.2" → wall -1, index 2. */
export const refOf = (path: UnitPath) => {
  const n = path.split('.').map(Number)
  return path.startsWith('walls') ? { wall: n[1]!, index: n[3]! } : { wall: -1, index: n[1]! }
}
export const pathOf = ({ wall, index }: { wall: number; index: number }): UnitPath => (wall < 0 ? `freeUnits.${index}` : `walls.${wall}.units.${index}`)

/** A wall unit's height: off the wall = on the floor, whatever number its box still keeps. */
interface Height {
  onWall: boolean
  fromFloorMm: number | null
}
const mmUp = (h: Height) => (h.onWall ? Number(h.fromFloorMm) || 0 : 0)
/** As the form and the server allow (for a wall whose height is not typed yet). */
const MAX_FROM_FLOOR_MM = 20_000

/**
 * Moving, turning, copying and removing a unit, shared by the 2D plan (task E.5) and the 3D view (task F.30): the same steps,
 * the same stops and the same Undo. Everything reads the form's latest values, because a drag steps faster than the page draws.
 */
export function useUnitMoves(form: UseFormReturn<SiteDesignValues>, unitTypes: UnitTypeOption[], check: (opts?: { quiet?: boolean }) => boolean) {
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
  const putAt = (path: UnitPath, was: ReturnType<typeof placeOf>) => {
    const keys = path.startsWith('free') ? (['xMm', 'yMm', 'rotationDegrees'] as const) : (['fromLeftMm'] as const)
    keys.forEach((k) => form.setValue(`${path}.${k}` as `freeUnits.${number}.${typeof k}`, was[k], { shouldDirty: true }))
  }
  /** Each drag or turn can be undone from the toast (only the place and angle go back). */
  const end = (path: UnitPath, more: { description?: string; instead?: string } = {}) => {
    const was = before.current
    if (!check()) return // task E.12: refused, so nothing to undo
    const now = placeOf(path)
    if (!was || (Object.keys(now) as (keyof typeof now)[]).every((k) => now[k] === was[k])) return
    const code = form.getValues(path).code
    toast({
      tone: 'info',
      title: `${code || 'Unit'} ${now.rotationDegrees !== was.rotationDegrees ? 'turned' : 'moved'}`,
      ...more,
      action: { label: 'Undo', onClick: () => { const at = unitByCode(form, path, code); if (at) putAt(at, was) } },
    })
  }

  // Task F.37: up and down a wall. Kept apart from `before`, so the Undo of a drag never changes the height, nor this one the place.
  const lifting = useRef<{ path: UnitPath; was: Height; why: string; steps: number; last: number } | null>(null)
  // The height steps that can still be undone, oldest first: undoing one takes back the later ones of that unit too.
  const lifts = useRef<{ unit: string }[]>([])
  const heightAt = (path: UnitPath): Height => {
    const v = form.getValues(path)
    return { onWall: !!v?.onWall, fromFloorMm: v?.fromFloorMm ?? null }
  }
  const setHeight = (path: UnitPath, h: Height) => {
    form.setValue(`${path}.onWall` as `freeUnits.${number}.onWall`, h.onWall, { shouldDirty: true })
    form.setValue(`${path}.fromFloorMm` as `freeUnits.${number}.fromFloorMm`, h.fromFloorMm, { shouldDirty: true })
  }
  /** Puts the unit's bottom at `mm`; false (and nothing changed) when it would run into something. */
  const goTo = (path: UnitPath, mm: number) => {
    setHeight(path, mm > 0 ? { onWall: true, fromFloorMm: mm } : { onWall: false, fromFloorMm: null })
    return check({ quiet: true })
  }
  const lift = (path: UnitPath, oneMm: number) => {
    const run = lifting.current
    const { wall, index } = refOf(path)
    if (run?.path !== path || wall < 0) return false
    // A long hold goes faster after 10 steps: about 250 mm a second, with bigger steps on a slow tablet.
    const now = performance.now()
    const byMm = oneMm * (run.steps++ < 10 ? 1 : Math.min(5, Math.max(1, Math.round((now - run.last) / 40))))
    run.last = now
    const w = form.getValues(`walls.${wall}`)
    const from = mmUp(heightAt(path))
    const room = (Number(w.heightMm) || MAX_FROM_FLOOR_MM) - (Number(w.units[index]!.heightMm) || 0)
    const to = byMm > 0 ? Math.max(from, Math.min(from + byMm, room)) : Math.max(0, from + byMm)
    if (to === from) {
      run.why = byMm > 0 ? 'It is at the top of the wall.' : 'It stands on the floor.'
      return false
    }
    if (goTo(path, to)) return true
    run.why = 'Another unit or an opening is in the way.'
    // Up against it: what is left of the step, halving down to 1 mm.
    for (const mm of [32, 16, 8, 4, 2, 1]) {
      const at = mmUp(heightAt(path)) + Math.sign(byMm) * mm
      if (Math.abs(at - from) < Math.abs(to - from)) goTo(path, at)
    }
    return false
  }
  const liftEnd = () => {
    const run = lifting.current
    lifting.current = null
    if (!run || !form.getValues(run.path)) return
    const { path } = run
    const code = form.getValues(path).code
    const [from, to] = [mmUp(run.was), mmUp(heightAt(path))]
    if (from === to) return void (run.why && toast({ tone: 'error', title: `${code || 'Unit'} not moved`, description: run.why }))
    const step = { unit: code || path }
    lifts.current.push(step)
    const undo = () => {
      const k = lifts.current.indexOf(step)
      if (k < 0) return toast({ tone: 'info', title: `${code || 'Unit'} was already put back` })
      lifts.current = lifts.current.filter((s, i) => i < k || s.unit !== step.unit)
      const at = unitByCode(form, path, code)
      if (at) setHeight(at, run.was)
    }
    toast({
      tone: 'info',
      title: to ? `${code || 'Unit'} ${to > from ? 'raised' : 'lowered'} to ${formatLength(to, getLengthUnit())} from the floor` : `${code || 'Unit'} stands on the floor`,
      description: to ? run.why || undefined : undefined,
      action: { label: 'Undo', onClick: undo },
    })
  }

  const in3d: UnitMoves = {
    // A second finger on the other arrow belongs to the same hold.
    liftStart: (path) => { lifting.current ??= check() ? { path, was: heightAt(path), why: '', steps: 0, last: 0 } : null },
    lift,
    liftEnd,
    begin: (path) => {
      check({ quiet: true }) // the values as they are now are the last good ones
      // What stands in the units does not matter here, and is a lot to look through at each step.
      const empty = (u: SceneUnit): SceneUnit => ({ ...u, placements: [], bases: [], trays: [] })
      const full = fromValues(form.getValues())
      const shop = { ...full, walls: full.walls.map((w) => ({ ...w, units: w.units.map(empty) })), freeUnits: full.freeUnits.map(empty) }
      const mover = unitMover(shop, unitTypes, path, judgeOf(shop, unitTypes, []))
      if (!mover) return null
      const was = JSON.stringify(form.getValues(path))
      return startMove(mover, (at, refused, arrows) => {
        const instead = arrows ? path : undefined
        const stopped = (why: string) => toast({ tone: 'error', title: `${form.getValues(path)?.code || 'Unit'} not moved`, description: why })
        if (!at.dx && !at.dz) return void (refused && stopped(`${refused}.`))
        if (JSON.stringify(form.getValues(path)) !== was) return stopped('It has changed since.')
        const { fromLeftMm, xMm, yMm } = mover.look(at)
        start(path)
        putAt(path, { ...before.current!, fromLeftMm, xMm, yMm })
        end(path, { instead, description: refused ? 'Stopped at the last spot that fits.' : undefined })
      })
    },
    turnBy: (path, degrees) => {
      const { wall, index } = refOf(path)
      if (wall >= 0) return
      start(path)
      if (turnFree(index, turn(before.current!.rotationDegrees, degrees))) end(path)
      else toast({ tone: 'error', title: `${form.getValues(path).code || 'Unit'} not turned`, description: 'There is no room: it would overlap another unit. Move it first.' })
    },
    duplicate: (path) => {
      const copy = duplicateUnit(form, toast, unitTypes, check, refOf(path))
      return copy && { unit: pathOf(copy), code: form.getValues(pathOf(copy)).code || null }
    },
    remove: (path) => removeUnit(form, toast, refOf(path)),
  }
  return { moveFree, moveWall, turnFree, start, end, in3d }
}
