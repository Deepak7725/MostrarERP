import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ACTION_TOAST_MS, ERROR_TOAST_MS, ToastProvider, TOAST_MS } from './Toast'
import { useToast, type ToastInput } from './toastContext'

function Fire({ toasts }: { toasts: ToastInput[] }) {
  const show = useToast()
  return <button onClick={() => toasts.forEach(show)}>Fire</button>
}

describe('Toast (role test fix, 30 Nov 2026)', () => {
  afterEach(() => vi.useRealTimers())

  it('keeps at most three, drops the oldest, and closes success after 3 s even when the window is not focused', () => {
    vi.useFakeTimers()
    const four = ['One', 'Two', 'Three', 'Four'].map((title): ToastInput => ({ tone: 'success', title }))
    render(<ToastProvider><Fire toasts={four} /></ToastProvider>)
    act(() => window.dispatchEvent(new Event('blur')))
    fireEvent.click(screen.getByRole('button', { name: 'Fire' }))
    expect(screen.queryByText('One')).toBeNull()
    expect(screen.getByText('Four')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(TOAST_MS + 50))
    expect(screen.queryByText('Four')).toBeNull()
  })

  it('keeps errors longer, then closes them too', () => {
    vi.useFakeTimers()
    render(<ToastProvider><Fire toasts={[{ tone: 'error', title: 'Could not save' }]} /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Fire' }))
    act(() => vi.advanceTimersByTime(TOAST_MS + 50))
    expect(screen.getByText('Could not save')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(ERROR_TOAST_MS))
    expect(screen.queryByText('Could not save')).toBeNull()
  })

  it('keeps a message with Undo for 12 s, and × still closes it sooner (task F.41)', () => {
    vi.useFakeTimers()
    render(<ToastProvider><Fire toasts={[{ tone: 'success', title: 'Removed', action: { label: 'Undo', onClick: () => {} } }]} /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Fire' }))
    act(() => vi.advanceTimersByTime(11_900))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(ACTION_TOAST_MS - 11_900))
    expect(screen.queryByText('Removed')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Fire' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('Removed')).toBeNull()
  })

  it('a later message with the same `instead` takes its place; its button brings the earlier one back (task F.52)', () => {
    const undo = vi.fn()
    render(<ToastProvider><Fire toasts={[1, 2, 3].map((n): ToastInput => ({ tone: 'info', title: 'C1 moved', instead: 'C1', action: { label: 'Undo', onClick: () => undo(n) } }))} /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Fire' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    for (let k = 0; k < 2; k++) fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(undo.mock.calls).toEqual([[3], [2], [1]])
    expect(screen.queryByText('C1 moved')).toBeNull()
  })
})
