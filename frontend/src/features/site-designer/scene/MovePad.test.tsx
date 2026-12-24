import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Landing, Move } from './landing'
import { MovePad, MovingWords } from './MovePad'
import { movingStore } from './moving'

const landing = (over: Partial<Landing> = {}): Landing => ({ dx: 10, dz: 0, why: null, good: { dx: 10, dz: 0 }, guides: [], near: { mm: 40, to: 'the edge' }, ...over })
const setup = () => {
  const move = { by: vi.fn(() => landing()), end: vi.fn() }
  const begin = vi.fn(() => move as unknown as Move)
  const store = movingStore()
  render(<>
    <MovePad hit={{ unit: 'freeUnits.0', rotationY: 0 }} across={false} begin={begin} step={(way) => ({ dx: way === 'left' ? -10 : 10, dz: 0 })} store={store} stillUntilRef={{ current: 0 }} beside />
    <MovingWords store={store} phone />
  </>)
  return { move, begin, store, arrow: (name: string) => screen.getByRole('button', { name }) }
}
beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('a tap is one move; the words stay a moment to be read, and the next tap does not wait for them', () => {
  const { move, begin, store, arrow } = setup()
  const tap = () => { fireEvent.pointerDown(arrow('Move it right'), { button: 0 }); fireEvent.pointerUp(arrow('Move it right')) }
  tap()
  expect(move.end).toHaveBeenCalledTimes(1)
  expect(screen.getByTestId('moving-words')).toHaveTextContent('It fits40 mm to the edge')
  tap()
  expect(begin).toHaveBeenCalledTimes(2)
  act(() => vi.advanceTimersByTime(2000))
  expect(store.get()).toBeNull()
})

it('a second arrow pressed meanwhile does nothing: the first lands, and the next one works', () => {
  const { move, begin, store, arrow } = setup()
  fireEvent.pointerDown(arrow('Move it right'), { button: 0 })
  fireEvent.pointerDown(arrow('Move it left'), { button: 0 })
  fireEvent.pointerUp(arrow('Move it left'))
  expect(move.end).not.toHaveBeenCalled()
  fireEvent.pointerUp(arrow('Move it right'))
  expect(move.end).toHaveBeenCalledTimes(1)
  expect(move.by).not.toHaveBeenCalledWith(-10, 0)
  act(() => vi.advanceTimersByTime(2000))
  expect(store.get()).toBeNull()
  fireEvent.pointerDown(arrow('Move it left'), { button: 0 })
  expect(begin).toHaveBeenCalledTimes(2)
})

it('a touch the device takes away puts it back', () => {
  const { move, store, arrow } = setup()
  fireEvent.pointerDown(arrow('Move it right'), { button: 0 })
  fireEvent.pointerCancel(arrow('Move it right'))
  expect(move.end).not.toHaveBeenCalled()
  expect(store.get()).toBeNull()
})
