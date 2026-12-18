import { useEffect, type RefObject } from 'react'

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
