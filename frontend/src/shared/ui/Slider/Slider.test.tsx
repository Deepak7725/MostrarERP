import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { Slider } from './Slider'

it('moves with the keyboard, stops at its ends, and says the size (task K.2)', async () => {
  const commit = vi.fn()
  const Box = () => {
    const [mm, setMm] = useState(1480)
    return <Slider aria-label="Width" value={mm} onChange={setMm} onCommit={commit} min={1000} max={1500} step={10} valueText={`${mm} mm`} />
  }
  render(<Box />)
  const thumb = screen.getByRole('slider', { name: 'Width' })
  expect(thumb).toHaveAttribute('aria-valuetext', '1480 mm')
  await userEvent.tab()
  expect(thumb).toHaveFocus()
  await userEvent.keyboard('{ArrowRight}')
  expect(thumb).toHaveAttribute('aria-valuetext', '1490 mm')
  expect(commit).toHaveBeenLastCalledWith(1490)
  await userEvent.keyboard('{PageUp}')
  expect(thumb).toHaveAttribute('aria-valuenow', '1500')
})
