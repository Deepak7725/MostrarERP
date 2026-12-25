import { act, fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useListState } from './useListState'
import { SEARCH_PAUSE_MS } from './useSearchPause'

// Task H.6: the server is asked after a pause in typing; Enter and Clear act at once.

beforeEach(() => { localStorage.clear(); vi.useFakeTimers() })
afterEach(() => vi.useRealTimers())
const open = () => {
  const { result } = renderHook(() => useListState('test.pause', { filters: { status: 'all' }, sort: 'name' }))
  const type = (text: string) => act(() => result.current.setSearch(text))
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
  return { now: () => result.current, type, wait }
}

it('shows the typing at once and asks once, after the pause, from page 1', () => {
  const { now, type, wait } = open()
  act(() => now().setPage(3))
  for (const text of ['g', 'go', 'gold']) { type(text); wait(100) }
  expect(now()).toMatchObject({ search: 'gold', searchFor: '', page: 3 }) // still the old question
  wait(SEARCH_PAUSE_MS)
  expect(now()).toMatchObject({ search: 'gold', searchFor: 'gold', page: 1 })
})

it('Enter, an emptied box and Clear filters do not wait', () => {
  const { now, type, wait } = open()
  type('gold')
  fireEvent.keyDown(window, { key: 'Enter' })
  expect(now().searchFor).toBe('gold')
  type('')
  expect(now().searchFor).toBe('')
  type('g')
  expect(now().searchFor).toBe('') // never the old "gold" again
  wait(SEARCH_PAUSE_MS)
  act(() => now().clear())
  expect(now()).toMatchObject({ search: '', searchFor: '' })
})
