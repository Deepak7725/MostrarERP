import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ERROR_TOAST_MS, ToastProvider, TOAST_MS } from './Toast'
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
})
