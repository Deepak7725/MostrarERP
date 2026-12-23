import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router'
import { CrashPage } from './CrashPage'

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => vi.restoreAllMocks())

function open(message: string) {
  const Broken = () => {
    throw new TypeError(message)
  }
  const router = createMemoryRouter([
    {
      path: '/',
      element: <><Link to="/ok">Leads</Link><Outlet /></>,
      children: [{ errorElement: <CrashPage />, children: [{ index: true, element: <Broken /> }, { path: 'ok', element: <p>Leads page</p> }] }],
    },
  ])
  render(<RouterProvider router={router} />)
}

it('asks for a reload when a page file is gone after an update (Chrome, Firefox, Safari wording)', () => {
  for (const words of ['Failed to fetch dynamically imported module: /assets/LeadsPage-old.js', 'error loading dynamically imported module: /assets/x.js', 'Importing a module script failed.']) {
    open(words)
  }
  expect(screen.getAllByText('This page could not be loaded')).toHaveLength(3)
  expect(screen.getAllByRole('button', { name: 'Reload' })).toHaveLength(3)
})

it('hides the technical message of any other failure, and the menu still leads to another page', async () => {
  open("Cannot read properties of undefined (reading 'x')")
  expect(screen.getByText('Something went wrong on this page')).toBeInTheDocument()
  expect(screen.queryByText(/Cannot read properties/)).toBeNull()
  fireEvent.click(screen.getByRole('link', { name: 'Leads' }))
  expect(await screen.findByText('Leads page')).toBeInTheDocument()
  expect(screen.queryByText('Something went wrong on this page')).toBeNull()
})
