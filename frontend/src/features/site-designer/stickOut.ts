// Task E.12 (owner, 18 Dec 2026): nothing may stick out. After each change (a field left, a drag let go, a tap) the whole
// design is checked; a change that brings a new problem is refused: the old values come back and an alert says why.
// Problems an old design already has may stay (it can still be opened and fixed), but it cannot be saved with them.
import { useEffect, useEffectEvent, useRef } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { useToast } from '../../shared/ui'
import type { GlassStyle } from '../design-library/designLibraryApi'
import { tracePlan } from './plan/plan'
import { freeUnitParts, shapesOverlap, unitLayout } from './plan/units'
import { fitWarnings, GONE, levelsOf, type PropSize } from './props/props'
import { baseWarnings } from './scene/bases'
import { trayWarnings } from './scene/trays'
import { overlapWarnings } from './scene/overlaps'
import type { GroupHit } from './scene/drag'
import { withUnit } from './scene/landing'
import { fromValues, type SceneShop, type SceneUnit } from './scene/look'
import { parseShelves, type SiteDesignValues } from './siteDesignSchema'

type Types = { id: number; glass: GlassStyle }[]
type Props = (PropSize & { id: number })[]

/** Task F.36: this problem is only that the shelf something stands on was taken out (not a board). */
export const shelfGone = (problem: string) => new RegExp(`Shelf \\d+ is ${GONE}`).test(problem)

/** Every way the design sticks out, one line each: "Wall 2 · A3: Runs 120 mm past the end of the wall." `known`: what is wrong inside each unit already looked at. */
export function stickOuts(shop: SceneShop, unitTypes: Types, props: Props, known = new WeakMap<SceneUnit, string[]>()): string[] {
  const glassOf = (u: SceneUnit) => unitTypes.find((t) => t.id === u.unitTypeId)?.glass ?? 'Front'
  const free = shop.freeUnits.map((u) => ({ ...u, glass: glassOf(u) }))
  const layout = unitLayout(shop.walls, free)
  const points = tracePlan(shop.walls).points
  const out = new Set<string>()
  const inside = (u: SceneUnit) => {
    const levels = levelsOf(u, glassOf(u))
    // Task F.36: props on a base whose shelf is gone are not named again; the base is.
    const standing = u.placements.filter((p) => !p.onBase || !u.bases?.[p.onBase - 1] || levels.some((l) => l.onBase === p.onBase))
    return [...standing.flatMap((p) => fitWarnings(p, levels, props.find((x) => x.id === p.propId))), ...baseWarnings(u, glassOf(u), u.bases ?? []), ...trayWarnings(u, glassOf(u), u.trays ?? []), ...overlapWarnings(u, glassOf(u), props)]
  }
  const unitProblems = (label: string, u: SceneUnit, own: string[]) => {
    const texts = known.get(u) ?? inside(u)
    known.set(u, texts)
    for (const text of [...own, ...texts]) out.add(`${label}: ${text}`)
  }
  shop.walls.forEach((w, i) => w.units.forEach((u, j) => {
    const top = (u.fromFloorMm ?? 0) + u.heightMm
    const tall = w.heightMm > 0 && top > w.heightMm ? [`Reaches ${top} mm; the wall is ${w.heightMm} mm high.`] : []
    unitProblems(`${w.name || `Wall ${i + 1}`} · ${u.code || u.name}`, u, [...layout.wallWarnings[i]![j]!, ...tall])
  }))
  free.forEach((u, j) => {
    const parts = freeUnitParts(u)
    const through = shop.walls.flatMap((w, i) => (parts.some((p) => shapesOverlap(p, [points[i]!, points[i + 1]!])) ? [`Goes through ${w.name || `Wall ${i + 1}`}.`] : []))
    unitProblems(u.code || u.name, shop.freeUnits[j]!, [...layout.freeWarnings[j]!, ...through])
  })
  return [...out]
}

/** Task F.33: how many problems of each kind, whatever the sizes and names: 290 mm over and then 100 mm over is the same problem. */
function kinds(problems: string[]) {
  const count = new Map<string, number>()
  for (const p of problems) {
    const kind = kindOf(p)
    count.set(kind, (count.get(kind) ?? 0) + 1)
  }
  return count
}
const kindOf = (problem: string) => problem.slice(problem.indexOf(': ') + 2).replace(/\d[\d,.]*(\s*(mm|cm|inch)\b)?/g, '#')

/** The problems a change brings: more of a kind than there were, the new ones by name when there are any. */
function newProblems(had: string[], all: string[]) {
  const [before, after] = [kinds(had), kinds(all)]
  const more = all.filter((p) => after.get(kindOf(p))! > (before.get(kindOf(p)) ?? 0))
  return more.some((p) => !had.includes(p)) ? more.filter((p) => !had.includes(p)) : more
}

/**
 * Task F.52: judges a move before it is made, by the same rule as the check on release, so green in 3D is never refused after:
 * the new problems with the unit at `path` as given.
 */
export function judgeOf(shop: SceneShop, unitTypes: Types, props: Props) {
  const known = new WeakMap<SceneUnit, string[]>()
  const had = stickOuts(shop, unitTypes, props, known)
  return (path: GroupHit['unit'], unit: SceneUnit) => newProblems(had, stickOuts(withUnit(shop, path, unit), unitTypes, props, known))
}

/** The box or button that has the focus, by its place on the page: putting values back draws the rows anew, and the keyboard would start at the top. */
function focusKeeper() {
  const el = document.activeElement
  const way: { parent: Element; at: number }[] = []
  for (let n = el; n?.parentElement; n = n.parentElement) way.push({ parent: n.parentElement, at: [...n.parentElement.children].indexOf(n) })
  return () => {
    if (!el || el.isConnected || document.activeElement !== document.body) return
    const from = way.findIndex((w) => w.parent.isConnected)
    const again = way.slice(0, from + 1).reduceRight<Element | undefined>((n, w) => n?.children[w.at], way[from]?.parent)
    if (again instanceof HTMLElement && again.tagName === el.tagName) again.focus({ preventScroll: true })
  }
}

/**
 * Watches the editor: after each change it refuses one that sticks out (old values back, alert). Returns the check (a drag
 * runs it before its Undo toast) and, for Save, what still sticks out (null when nothing does).
 */
export function useNoStickOut(form: UseFormReturn<SiteDesignValues>, unitTypes: Types, props: Props) {
  const toast = useToast()
  // One free unit and no walls: a counter on its own (task K.2b), judged at the height it hangs.
  const problemsOf = (v: SiteDesignValues) => stickOuts(fromValues(v, !v.walls.length && v.freeUnits.length === 1), unitTypes, props)
  const snapshot = () => {
    const values = structuredClone(form.getValues())
    return { values, problems: problemsOf(values) }
  }
  const good = useRef<ReturnType<typeof snapshot> | null>(null)
  const refocus = useRef<(() => void) | null>(null)
  useEffect(() => {
    refocus.current?.()
    refocus.current = null
  })
  /** Checks now: false when the change was refused (old values back, alert shown unless quiet: a 3D drag's steps, task F.15). */
  const check = (opts?: { quiet?: boolean }) => {
    good.current ??= snapshot()
    const now = form.getValues()
    // Only a new problem is refused: one the design already has may change size, so it can be put right step by step.
    const [had, all] = [good.current.problems, problemsOf(now)]
    const fresh = newProblems(had, all)
    // Task F.36 (owner): a shelf may go while things stand on it; they are kept, shown as "(gone)", and Save waits until they are moved.
    const gone = fresh.filter(shelfGone)
    const unreadable = [...now.walls.flatMap((w) => w.units), ...now.freeUnits].some((u) => !parseShelves(u.shelfHeights ?? '') && gone.some((p) => p.split(': ')[0]!.endsWith(u.code || u.name)))
    if (fresh.length === gone.length && !unreadable) {
      good.current = { values: structuredClone(now), problems: all }
      const more = gone.length > 2 ? ` And ${gone.length - 2} more.` : ''
      if (gone.length && !opts?.quiet) toast({ tone: 'error', title: 'Kept, but its shelf is gone', description: `Move it on the Props tab before you save. ${gone.slice(0, 2).join(' ')}${more}` })
      return true
    }
    refocus.current = focusKeeper()
    form.reset(structuredClone(good.current.values), { keepDefaultValues: true, keepErrors: true })
    if (!opts?.quiet) toast({ tone: 'error', title: unreadable ? 'Shelf heights not changed' : 'Not changed: it would stick out', description: unreadable ? 'Type them low to high, separated by commas: 400, 800.' : fresh.join(' ') })
    return false
  }
  const checkLater = useEffectEvent(() => { check() }) // always the latest check, from inside the listeners
  const start = useEffectEvent(() => { good.current ??= snapshot() }) // the values the editor opened with, problems and all
  useEffect(() => {
    start()
    // Listen once: re-subscribing on every render cleared the timer a tap had just set (Fill re-renders), so that tap went unchecked.
    let timer = 0
    // Typing in a box is checked when the box is left (change), not at every key, so 2500 is not refused on its way at 25.
    const later = (ev: Event) => {
      if (ev.type !== 'change' && ev.target instanceof HTMLElement && ev.target.closest('input, textarea, select')) return
      window.clearTimeout(timer)
      timer = window.setTimeout(checkLater, 0)
    }
    const kinds = ['change', 'click', 'pointerup', 'keyup'] as const
    kinds.forEach((k) => document.addEventListener(k, later, true))
    return () => {
      window.clearTimeout(timer)
      kinds.forEach((k) => document.removeEventListener(k, later, true))
    }
  }, [])
  const stillSticksOut = (v: SiteDesignValues) => {
    const left = problemsOf(v)
    return left.length ? `Nothing may stick out. Fix these first: ${left.join(' ')}` : null
  }
  /** Task F.27: the form was filled again (saved, or unsaved changes brought back): what is there now is the last good. */
  const restart = () => { good.current = snapshot() } // task F.32: at once, or the next change became the last good one unchecked
  return { check, stillSticksOut, restart }
}
