import { useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { slidFrom } from '../../plan/touchDrag'

interface Slide {
  shelf: number
  /** Where it stands now: mm above the base. */
  height: number
  /** The height under the finger (mm above the base); null = nowhere. */
  heightAt: (e: PointerEvent) => number | null
  onEnd: () => void
}

/**
 * A shelf's handle followed until the finger lifts, in 10 mm steps. The page is asked by its newest callbacks: those from when the
 * finger went down do not know yet where the shelf went. Used outside the canvas, where the page's new state arrives at once.
 */
export function useShelfSlide(onDrag?: (shelf: number, heightMm: number) => void, onMoved?: (shelf: number) => void) {
  const page = useRef({ onDrag, onMoved })
  useLayoutEffect(() => { page.current = { onDrag, onMoved } })
  return (el: HTMLElement, press: { pointerId: number; clientX: number; clientY: number }, { shelf, height, heightAt, onEnd }: Slide) => {
    const id = press.pointerId
    let [last, slid, asked] = [height, false, false]
    el.setPointerCapture(id)
    const slide = (e: PointerEvent) => {
      if (e.pointerId !== id || !(slid ||= slidFrom(press, e))) return
      const next = Math.round((heightAt(e) ?? last) / 10) * 10
      if (next === last || next <= 0) return
      last = next
      asked = true
      page.current.onDrag?.(shelf, next)
    }
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      el.removeEventListener('pointermove', slide)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
      onEnd()
      if (!asked) return
      flushSync(() => page.current.onDrag?.(shelf, last)) // a quick finger lifts before the page has drawn the last step
      page.current.onMoved?.(shelf)
    }
    el.addEventListener('pointermove', slide)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
  }
}
export type ShelfSlide = ReturnType<typeof useShelfSlide>
