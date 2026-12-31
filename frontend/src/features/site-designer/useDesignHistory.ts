import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import type { SiteDesignValues } from './siteDesignSchema'

/** Steps kept; a big shop is about half a MB as text. */
const MAX_STEPS = 30
/** A change counts as one step once nothing else changed for this long (a held arrow is one step). */
const SETTLE_MS = 400

const textOf = (v: SiteDesignValues) => JSON.stringify(v)
const typing = () => document.activeElement?.matches('textarea, input:not([type=checkbox], [type=radio])')

/**
 * Task F.53: Undo and Redo for the whole design, always in sight beside the picture (the Undo in a message goes after 12 seconds).
 * Each settled change is a step; what is typed in a box is one step, taken when the box is left. `changed` = the watched form values.
 * `started`: before it is true there is nothing to go back to (a counter has no type yet), so the first step is the first started design.
 */
export function useDesignHistory(form: UseFormReturn<SiteDesignValues>, changed: unknown, restored: () => void, started: (v: SiteDesignValues) => boolean = () => true) {
  const steps = useRef<{ past: string[]; now: string | null; future: string[] }>({ past: [], now: null, future: [] })
  const [can, setCan] = useState({ undo: false, redo: false })
  const show = () => setCan({ undo: steps.current.past.length > 0, redo: steps.current.future.length > 0 })

  const settle = () => {
    if (!started(form.getValues())) return
    const s = steps.current
    const next = textOf(form.getValues())
    if (next === s.now) return
    if (s.now !== null) steps.current = { past: [...s.past, s.now].slice(-MAX_STEPS), now: next, future: [] }
    else s.now = next
    show()
  }
  const settleNow = useEffectEvent(settle)
  useEffect(() => {
    let timer = 0
    const wait = () => {
      timer = window.setTimeout(() => {
        if (!typing()) return settleNow()
        if (textOf(form.getValues()) !== steps.current.now) setCan({ undo: true, redo: false }) // Undo works from inside the box too
        wait()
      }, SETTLE_MS)
    }
    if (steps.current.now === null) settleNow()
    else wait()
    return () => window.clearTimeout(timer)
  }, [changed, form])

  const go = (way: 'undo' | 'redo') => {
    settle() // a change made just now is a step too
    const { past, now, future } = steps.current
    const to = way === 'undo' ? past.at(-1) : future[0]
    if (to === undefined || now === null) return
    steps.current = way === 'undo' ? { past: past.slice(0, -1), now: to, future: [now, ...future] } : { past: [...past, now], now: to, future: future.slice(1) }
    form.reset(JSON.parse(to) as SiteDesignValues, { keepDefaultValues: true })
    restored()
    show()
  }
  return {
    ...can,
    onUndo: () => go('undo'),
    onRedo: () => go('redo'),
    /** What was just written is a step of its own, however soon the next tap comes. */
    step: settle,
    /** Fills the form again from the server: that is no step of the person's (rows get their ids), but what they did just before is. */
    refill: (fill: () => void) => {
      settle()
      fill()
      steps.current.now = textOf(form.getValues())
    },
  }
}

export type DesignHistory = Pick<ReturnType<typeof useDesignHistory>, 'undo' | 'redo' | 'onUndo' | 'onRedo'>
