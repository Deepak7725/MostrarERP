import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Fallback } from './PropInstances'

it('a prop that did not load is forgotten, and asked for again when online or when one more is added', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  let works = false
  const forget = vi.fn()
  const Model = () => { if (!works) throw new Error('Could not load'); return <p>real prop</p> }
  const at = (n: number) => <Fallback fallback={<p>block</p>} again={n} forget={forget}><Model /></Fallback>
  const view = render(at(1))
  expect(screen.getByText('block')).toBeInTheDocument()
  expect(forget).toHaveBeenCalledTimes(1)
  view.rerender(at(2))
  expect(forget).toHaveBeenCalledTimes(2) // asked again, still not there
  works = true
  act(() => void window.dispatchEvent(new Event('online')))
  expect(screen.getByText('real prop')).toBeInTheDocument()
})
