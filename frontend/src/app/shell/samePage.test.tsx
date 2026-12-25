import { act, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeAll, expect, it, vi } from 'vitest'
import { Breadcrumbs } from '../../shared/ui'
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

it('a new page takes the focus and names the tab; a field it focuses itself keeps the focus (task H.5)', async () => {
  const router = createMemoryRouter([{ element: <AppShell />, children: [
    { path: '/orders', element: <p>list</p>, handle: { crumbs: ['Sales', 'Orders'] } },
    { path: '/orders/7', element: <Breadcrumbs items={[{ label: 'Orders', to: '/orders' }, { label: 'SO/0007' }]} />, handle: { crumbs: ['Sales', 'Orders'] } },
    { path: '/leads/new', element: <input autoFocus aria-label="Name" />, handle: { crumbs: ['CRM', 'Leads', 'Add'] } },
  ] }], { initialEntries: ['/orders'] })
  render(<RouterProvider router={router} />)
  expect(document.title).toBe('Orders · Mostrar ERP')
  expect(document.body).toHaveFocus()

  await act(() => router.navigate('/orders/7'))
  expect(document.title).toBe('SO/0007 · Orders · Mostrar ERP')
  expect(screen.getByRole('main')).toHaveFocus()

  await act(() => router.navigate('/leads/new'))
  expect(document.title).toBe('Add · Leads · Mostrar ERP')
  expect(screen.getByLabelText('Name')).toHaveFocus()
})
