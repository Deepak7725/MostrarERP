import { fireEvent, render } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { FloorPlan } from './FloorPlan'

// Task F.33: one plan unit is one screen pixel here (jsdom draws nothing).
const same = { a: 1, b: 0, inverse: () => same }
beforeEach(() => {
  Object.assign(SVGElement.prototype, { getScreenCTM: () => same, setPointerCapture: () => undefined })
  vi.stubGlobal('DOMPoint', class { x: number; y: number; constructor(x: number, y: number) { this.x = x; this.y = y } matrixTransform() { return this } })
})

const setup = () => {
  const [onMoveFree, onTurnFree, onDragEnd] = [vi.fn(), vi.fn(), vi.fn()]
  const walls = Array.from({ length: 4 }, (_, i) => ({ name: `W${i}`, lengthMm: 4000, cornerDegrees: 90, openings: [] }))
  const corners = [{ x: 1000, y: 1000 }, { x: 2000, y: 1000 }, { x: 2000, y: 1500 }, { x: 1000, y: 1500 }]
  const unit = { key: 'f0', label: 'C1', title: 'C1', colour: '#ccc', corners, at: { x: 1500, y: 1250 }, rotation: 0, freeIndex: 0 }
  const { container } = render(<FloorPlan walls={walls as never} units={[unit] as never} active={null} onMoveFree={onMoveFree} onTurnFree={onTurnFree} onDragEnd={onDragEnd} />)
  const shape = container.querySelector('polygon[data-unit]')!
  const at = (pointerId: number, clientX: number) => ({ pointerId, clientX, clientY: 1250 })
  return { container, shape, at, onMoveFree, onTurnFree, onDragEnd }
}

it('a tap that shakes a little picks the unit and moves nothing', () => {
  const { container, shape, at, onMoveFree, onTurnFree, onDragEnd } = setup()
  fireEvent.pointerDown(shape, at(1, 1500))
  fireEvent.pointerMove(shape, at(1, 1504))
  fireEvent.pointerUp(shape, at(1, 1504))
  const handle = container.querySelector('[role=slider]')!
  fireEvent.pointerDown(handle, at(1, 1500))
  fireEvent.pointerMove(handle, at(1, 1504))
  fireEvent.pointerUp(handle, at(1, 1504))
  expect([onMoveFree, onTurnFree, onDragEnd].map((f) => f.mock.calls.length)).toEqual([0, 0, 0])
})

it('only the finger that took hold drags the unit and lets it go', () => {
  const { shape, at, onMoveFree, onDragEnd } = setup()
  fireEvent.pointerDown(shape, at(1, 1500))
  fireEvent.pointerMove(shape, at(2, 3000))
  fireEvent.pointerUp(shape, at(2, 3000))
  expect(onMoveFree).not.toHaveBeenCalled()
  fireEvent.pointerMove(shape, at(1, 1700))
  expect(onMoveFree).toHaveBeenLastCalledWith(0, 1700, 1250)
  fireEvent.pointerUp(shape, at(1, 1700))
  expect(onDragEnd).toHaveBeenCalledOnce()
})

it('an empty plan has no button of its own (the design page and the customer’s link)', () => {
  const { container, rerender } = render(<FloorPlan walls={[]} />)
  expect(container.textContent).toContain('Add the walls')
  expect(container.querySelector('button')).toBeNull()
  rerender(<FloorPlan walls={[]} emptyAction={<button>Start</button>} />)
  expect(container.querySelector('button')).not.toBeNull()
})
