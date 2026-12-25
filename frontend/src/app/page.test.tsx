import { act, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode, useReducer, useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CrashPage } from '../features/coming-soon/CrashPage'
import * as pages from './lazyPages'
import { NAV } from './nav'
import { page } from './page'
import { preloadLink } from './preload'

// Task H.6: a page fetched ahead opens at once, and an open page is never started afresh.

let opened = 0
function Form() {
  const [n] = useState(() => ++opened)
  return <input aria-label="Name" data-opening={n} />
}

/** A page whose code arrives when the test says so. */
function slowPage() {
  let arrive = () => {}
  const load = vi.fn(() => new Promise<typeof Form>((resolve) => { arrive = () => resolve(Form) }))
  return { Route: page(load), load, arrive: () => act(async () => arrive()) }
}

function Shell({ Route }: { Route: ReturnType<typeof page> }) {
  const [n, again] = useReducer((x: number) => x + 1, 0)
  return <><button onClick={again}>again {n}</button><Route /></>
}

describe('a page loaded on demand', () => {
  it('draws at once when its code was fetched ahead, without the loader', async () => {
    const { Route, load, arrive } = slowPage()
    const ahead = Route.preload()
    await arrive()
    await ahead
    render(<Route />)
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('keeps what is typed when the code is fetched ahead, and drawn, again after the page opened', async () => {
    const { Route, arrive } = slowPage()
    render(<StrictMode><Shell Route={Route} /></StrictMode>)
    expect(screen.getByRole('status')).toBeInTheDocument()
    await arrive()
    const box = await screen.findByLabelText('Name')
    fireEvent.change(box, { target: { value: 'Lakshmi Jewellers' } })
    await act(() => Route.preload())
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button'))
    expect(screen.getByLabelText('Name')).toBe(box) // the very same box
    expect(box).toHaveValue('Lakshmi Jewellers')
  })

  it('says "could not be loaded" when its file is gone after an update; fetching ahead stays silent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Route = page(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/LeadsPage-old.js')))
    await expect(Route.preload()).resolves.toBeUndefined()
    const router = createMemoryRouter([{ path: '/', element: <Route />, errorElement: <CrashPage /> }])
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('This page could not be loaded')).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})

describe('fetching ahead', () => {
  afterEach(() => { Reflect.deleteProperty(navigator, 'connection'); vi.restoreAllMocks() })

  it('knows the page of every menu address, and the record pages behind a row', () => {
    for (const p of NAV.flatMap((g) => g.items).flatMap((i) => i.pages)) expect(pages.pagesOf(p.path), p.path).toHaveLength(1)
    expect(pages.pagesOf('/orders')).toEqual([pages.OrdersRoute])
    expect(pages.pagesOf('/orders/7')).toEqual([pages.OrderRoute])
    expect(pages.pagesOf('/settings/tax')).toEqual([pages.SettingsRoute])
    expect(pages.pagesOf('/nothing')).toEqual([])
  })

  it('starts on hover or focus of a link, not outside links, and never with data saver on', () => {
    const preload = vi.spyOn(pages.OrdersRoute, 'preload').mockResolvedValue()
    render(<div onPointerOver={preloadLink} onFocus={preloadLink}><a href="/orders"><b>Orders</b></a><a href="https://example.com/orders">Out</a><i>text</i></div>)
    fireEvent.pointerOver(screen.getByText('Out'))
    fireEvent.pointerOver(screen.getByText('text'))
    expect(preload).not.toHaveBeenCalled()
    fireEvent.pointerOver(screen.getByText('Orders'))
    fireEvent.focus(screen.getByText('Orders').parentElement!)
    expect(preload).toHaveBeenCalledTimes(2)
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true })
    fireEvent.pointerOver(screen.getByText('Orders'))
    expect(preload).toHaveBeenCalledTimes(2)
  })
})
