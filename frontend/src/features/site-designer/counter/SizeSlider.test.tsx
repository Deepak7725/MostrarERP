import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { SizeSlider } from './SizeSlider'
import { wall } from './testUnit'

it('the reason a slide stopped stays after letting go, until something else on the counter changes (task K.2)', () => {
  const Box = () => {
    const [unit, setUnit] = useState(wall())
    const fit = (mm: number) => ({ unit: { ...unit, widthMm: Math.min(2000, mm) }, value: Math.min(2000, mm), why: mm > 2000 ? 'Too wide.' : null })
    return (
      <>
        <SizeSlider label="Width" value={unit.widthMm} min={1000} max={4000} fit={fit} unit={unit} words={(t) => t} onDraft={() => undefined} onApply={setUnit} />
        <button type="button" onClick={() => setUnit({ ...unit, litShelves: true })}>Lights</button>
      </>
    )
  }
  render(<Box />)
  const track = screen.getByRole('slider', { name: 'Width' }).closest<HTMLElement>('[aria-disabled]')!
  track.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 44, right: 300, bottom: 44, x: 0, y: 0, toJSON: () => '' })
  Object.assign(track, { setPointerCapture: () => undefined, hasPointerCapture: () => true, releasePointerCapture: () => undefined })
  fireEvent(track, new MouseEvent('pointerdown', { bubbles: true, clientX: 250, button: 0 }))
  expect(screen.getByText('Too wide.')).toBeVisible()
  fireEvent(track, new MouseEvent('pointerup', { bubbles: true, clientX: 250 }))
  expect(screen.getByRole('textbox')).toHaveValue('2000')
  expect(screen.getByText('Too wide.')).toBeVisible()
  fireEvent.click(screen.getByText('Lights'))
  expect(screen.queryByText('Too wide.')).toBeNull()
})
