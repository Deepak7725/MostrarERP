import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Nudge } from './PlaceControls'

describe('a held arrow (task F.37)', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const setup = (limit = 1000) => {
    const calls: string[] = []
    let n = 0
    const view = render(<Nudge label="Up" icon={null} step={() => { calls.push('step'); return ++n < limit }} onStart={() => calls.push('start')} onEnd={() => calls.push('end')} />)
    return { ...view, calls, button: screen.getByRole('button', { name: 'Up' }) }
  }

  it('starts and ends once round a long hold', () => {
    const { calls, button } = setup()
    fireEvent.pointerDown(button, { button: 0 })
    act(() => { vi.advanceTimersByTime(1000) })
    fireEvent.pointerUp(button)
    fireEvent.pointerLeave(button)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(calls.filter((c) => c === 'step').length).toBeGreaterThan(5)
    expect([calls[0], calls.at(-1), calls.filter((c) => c !== 'step').length]).toEqual(['start', 'end', 2])
  })

  it('ends when refused, and when it goes from the screen', () => {
    const refused = setup(1)
    fireEvent.pointerDown(refused.button, { button: 0 })
    expect(refused.calls).toEqual(['start', 'step', 'end'])
    refused.unmount()
    const gone = setup()
    fireEvent.pointerDown(gone.button, { button: 0 })
    gone.unmount()
    expect(gone.calls).toEqual(['start', 'step', 'end'])
  })

  it('one key press is one step', () => {
    const { calls, button } = setup()
    fireEvent.click(button, { detail: 0 })
    expect(calls).toEqual(['start', 'step', 'end'])
  })
})
