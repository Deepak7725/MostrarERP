import { act, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeAll, expect, it, vi } from 'vitest'
import { AppShell } from './AppShell'

vi.mock('./TopBar', () => ({ TopBar: () => null }))
vi.mock('./SidebarNav', () => ({ SidebarNav: () => null }))
vi.mock('./SectionTabs', () => ({ SectionTabs: () => null }))
beforeAll(() => {
  window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})

let made = 0
function Page() {
  const [n] = useState(() => ++made)
  return <p>page {n}</p>
}

it('keeps the page on screen when it only moves to its own new address, and starts afresh otherwise', async () => {
  const router = createMemoryRouter([{ element: <AppShell />, children: [{ path: '/new', element: <Page /> }, { path: '/:id/edit', element: <Page /> }] }], { initialEntries: ['/new'] })
  render(<RouterProvider router={router} />)
  expect(screen.getByText('page 1')).toBeTruthy()
  await act(() => router.navigate('/5/edit', { replace: true, state: { samePage: true } }))
  expect(screen.getByText('page 1')).toBeTruthy()
  await act(() => router.navigate('/new'))
  expect(screen.getByText('page 2')).toBeTruthy()
})
