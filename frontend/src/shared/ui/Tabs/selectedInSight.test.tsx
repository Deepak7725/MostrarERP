import { expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { Tabs, TabsList, TabsTrigger } from './Tabs'

it('the selected tab is brought into sight at the start and after a change, by moving the row only', async () => {
  // jsdom lays nothing out: a 300 px row, each tab 100 px wide, one after the other.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const tab = this.getAttribute('role') === 'tab'
    const row = this.closest('[role="tablist"]')
    return new DOMRect(tab && row ? [...row.children].indexOf(this) * 100 - row.scrollLeft : 0, 0, tab ? 100 : 300, 40)
  })
  const page = (value: string) => <Tabs value={value}><TabsList>{['a', 'b', 'c', 'd', 'e', 'f'].map((t) => <TabsTrigger key={t} value={t}>{t}</TabsTrigger>)}</TabsList></Tabs>
  const { rerender } = render(page('e'))
  expect(screen.getByRole('tablist').scrollLeft).toBe(300)
  rerender(page('c'))
  await waitFor(() => expect(screen.getByRole('tablist').scrollLeft).toBe(100))
  vi.restoreAllMocks()
})
