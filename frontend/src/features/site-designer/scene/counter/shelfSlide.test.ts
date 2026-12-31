import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useShelfSlide } from './shelfSlide'

/** As the counter page does it: the height is a draft while it slides, and is written when let go. */
const written = vi.fn()
const usePage = () => {
  const [draft, setDraft] = useState<number | null>(null)
  return useShelfSlide((_, mm) => setDraft(mm), (shelf) => { if (draft !== null) written(shelf, draft) })
}
const fire = (el: HTMLElement, type: string, clientY: number, pointerId = 1) => el.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: 0, clientY }), { pointerId }))
const press = () => {
  const { result } = renderHook(usePage)
  const el = Object.assign(document.createElement('canvas'), { setPointerCapture: vi.fn() })
  const onEnd = vi.fn()
  result.current(el, { pointerId: 1, clientX: 0, clientY: 0 }, { shelf: 2, height: 500, heightAt: (e) => 500 - e.clientY, onEnd })
  return { el, onEnd }
}
beforeEach(() => written.mockClear())

it('writes the height where the handle was let go', () => {
  const { el, onEnd } = press()
  act(() => void fire(el, 'pointermove', -52))
  act(() => void fire(el, 'pointermove', -98))
  act(() => void fire(el, 'pointerup', -98))
  expect(written.mock.calls).toEqual([[2, 600]])
  expect(onEnd).toHaveBeenCalledTimes(1)
  act(() => void fire(el, 'pointermove', -200))
  act(() => void fire(el, 'pointerup', -200))
  expect(written).toHaveBeenCalledTimes(1)
})

it('loses nothing of a quick slide: let go before the page has drawn it', () => {
  const { el } = press()
  act(() => {
    fire(el, 'pointermove', -98)
    fire(el, 'pointerup', -98)
  })
  expect(written.mock.calls).toEqual([[2, 600]])
})

it('writes nothing for a tap or another finger; back where it stood is told too, so the page ends its draft', () => {
  const { el } = press()
  act(() => void fire(el, 'pointermove', -98, 2))
  act(() => void fire(el, 'pointermove', -3))
  act(() => void fire(el, 'pointerup', -3))
  expect(written).not.toHaveBeenCalled()
  const again = press().el
  act(() => void fire(again, 'pointermove', -98))
  act(() => void fire(again, 'pointermove', 0))
  act(() => void fire(again, 'pointerup', 0))
  expect(written.mock.calls).toEqual([[2, 500]])
})
