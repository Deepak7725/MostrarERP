import { useEffect, type RefObject } from 'react'

/** A press that moves more pixels than this is a drag, not a tap: a finger is never quite still (tasks D.22, F.33). */
export const DRAG_SLOP_PX = 6
export interface Press { clientX: number; clientY: number }
/** Where a press began (the event itself is not kept). */
export const pressAt = ({ clientX, clientY }: Press): Press => ({ clientX, clientY })
export const slidFrom = (press: Press, now: Press) => Math.hypot(now.clientX - press.clientX, now.clientY - press.clientY) > DRAG_SLOP_PX

/** True when the touch starts on a shape (or a parent up to `root`) whose CSS says `touch-action: none`. */
export function blocksScroll(target: EventTarget | null, root: Element): boolean {
  for (let el = target instanceof Element ? target : null; el; el = el === root ? null : el.parentElement) {
    if (getComputedStyle(el).touchAction === 'none') return true
  }
  return false
}

/**
 * iPad Safari ignores `touch-action: none` on SVG shapes, so a finger drag on a unit, base or prop scrolled
 * the page and cancelled the drag. A non-passive touchmove that calls preventDefault keeps that finger for
 * the drag; touches that start anywhere else still scroll and zoom as usual.
 */
export function useTouchDrag(ref: RefObject<SVGSVGElement | null>, shown: boolean) {
  // `shown`: the drawing is on screen (both callers return a message instead while there are no walls).
  useEffect(() => {
    const root = ref.current
    if (!root) return
    let mine = false
    const start = (e: TouchEvent) => { mine = e.touches.length === 1 && blocksScroll(e.target, root) }
    const move = (e: TouchEvent) => { if (mine && e.cancelable) e.preventDefault() }
    root.addEventListener('touchstart', start, { passive: true })
    root.addEventListener('touchmove', move, { passive: false })
    return () => {
      root.removeEventListener('touchstart', start)
      root.removeEventListener('touchmove', move)
    }
  }, [ref, shown])
}
