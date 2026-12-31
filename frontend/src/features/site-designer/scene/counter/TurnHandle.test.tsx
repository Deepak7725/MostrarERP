import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { TurnHandle } from './TurnHandle'

it('turns the front to the side of the arrow key, and says which way it stands', () => {
  const to = vi.fn()
  const start = () => ({ to, end: vi.fn(), look: vi.fn() }) as never
  render(<TurnHandle handleRef={{ current: null }} name="Neck" degrees={30} start={start} turning={null} onTurning={() => {}} />)
  const handle = screen.getByRole('slider', { name: 'Turn Neck' })
  expect(handle).toHaveAttribute('aria-valuetext', '30° left')
  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  fireEvent.keyDown(handle, { key: 'ArrowLeft' })
  expect(to.mock.calls).toEqual([[15], [45]])
})
