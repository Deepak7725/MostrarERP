import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '../../../shared/api/http'
import { contactLinks } from './contactLinks'
import { SharedDesignPage } from './SharedDesignPage'
import { wall as showcase, wallType } from '../counter/testUnit'
import type { SharedDesign } from './sharedDesignApi'

const at = vi.hoisted(() => ({ scene: false, broken: false, answer: (): Promise<unknown> => new Promise(() => {}) })) // not a vi.fn: its calls from before the test are cleared
vi.mock('../scene/ShopScene', () => {
  at.scene = true
  return { default: ({ mode }: { mode: string }) => { if (at.broken) throw new Error('no WebGL'); return <p>Picture: {mode}</p> } }
})
vi.mock('../counter/ReadyScene', () => ({ default: ({ open }: { open: number | null }) => <p>Counter: {open ?? 'whole'}</p> }))
vi.mock('./sharedDesignApi', async (real) => ({ ...(await real<typeof import('./sharedDesignApi')>()), getSharedDesign: () => at.answer() }))

const wall = { units: [], openings: [] }
const design = {
  companyName: 'Mostrar Pack', logo: null, partyName: 'Sri Lakshmi', showroom: 'RS Puram', floorName: 'Ground floor', number: 'SD/0012', revision: 'B', validTill: '2027-01-08',
  walls: [wall, wall, wall, wall], freeUnits: [], unitTypes: [], colours: [], themes: [], backdrops: [], props: [], eyeHeightMm: 1600, companyPhone: '+91 98430 12345',
} as unknown as SharedDesign

const open = (answer: () => Promise<unknown>) => {
  at.answer = answer
  const router = createMemoryRouter([{ path: '/view/:token', element: <SharedDesignPage /> }], { initialEntries: ['/view/abc'] })
  return render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>)
}

let webgl: unknown
beforeEach(() => {
  at.broken = false
  webgl = { getExtension: () => null }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => webgl as never)
  return () => vi.restoreAllMocks()
})

it('loads the 3D part while the design is still on its way, and says so (task F.49)', async () => {
  open(() => new Promise(() => {}))
  expect(screen.getByRole('status')).toHaveTextContent('Opening your design')
  await waitFor(() => expect(at.scene).toBe(true))
})

it('shows the company, the shop, Walk and Present, and no document numbers (task H.10)', async () => {
  const { container } = open(() => Promise.resolve(design))
  expect(await screen.findByText('Picture: orbit')).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sri Lakshmi')
  expect(screen.getByRole('banner')).toHaveTextContent('Mostrar Pack')
  expect(container).not.toHaveTextContent(/SD\/0012|Rev/)
  await userEvent.click(screen.getByRole('button', { name: 'Walk' }))
  expect(screen.getByText('Picture: walk')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Present' }))
  expect(screen.getByRole('dialog', { name: 'Sri Lakshmi · Ground floor' })).toBeInTheDocument()
})

it('a counter alone opens as a counter: tap a shelf to see it, no Walk (task K.2)', async () => {
  const unit = { ...showcase(400), shelfHeights: [400], id: 1 }
  open(() => Promise.resolve({ ...design, isCounter: true, floorName: 'Wall counter 1', walls: [], freeUnits: [unit], unitTypes: [wallType] }))
  expect(await screen.findByText('Counter: whole')).toBeInTheDocument()
  expect(document.title).toBe('Your counter · Mostrar Pack')
  expect(screen.queryByRole('button', { name: 'Walk' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Shelf 2' }))
  await userEvent.click(screen.getByRole('button', { name: 'See this shelf' }))
  expect(screen.getByText('Counter: 1')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Back to the counter' }))
  expect(screen.getByText('Counter: whole')).toBeInTheDocument()
})

it('the logo stands in for the name; no phone means no buttons for it', async () => {
  open(() => Promise.resolve({ ...design, logo: 'data:image/png;base64,AA', companyPhone: null }))
  expect(await screen.findByRole('img', { name: 'Mostrar Pack' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Call|WhatsApp/ })).toBeNull()
})

it('Call for any phone, WhatsApp only for an Indian mobile number', () => {
  expect(contactLinks('+91 98430 12345', 'Sri Lakshmi, Ground floor')).toEqual({
    call: 'tel:+919843012345',
    whatsApp: `https://wa.me/919843012345?text=${encodeURIComponent('Hello, I am looking at the 3D design of Sri Lakshmi, Ground floor.')}`,
  })
  expect(contactLinks('98430-12345', 'x').whatsApp).toContain('wa.me/919843012345')
  expect(contactLinks('(0422) 2345678', 'x')).toEqual({ call: 'tel:04222345678', whatsApp: null })
  expect(contactLinks('080 1234 5678', 'x').whatsApp).toBeNull()
  expect(contactLinks('+971 50 123 4567', 'x').whatsApp).toBeNull()
  expect(contactLinks(null, 'x')).toEqual({ call: null, whatsApp: null })
  expect(contactLinks('  ', 'x')).toEqual({ call: null, whatsApp: null })
})

it.each([['the browser has none', () => { webgl = null }], ['it fails while starting', () => { at.broken = true }]])('no 3D (%s): kind words, the design sheet and Call stay', async (_, breakIt) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  breakIt()
  open(() => Promise.resolve(design))
  expect(await screen.findByText('The 3D view does not open in this browser')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Design sheet (PDF)' })).toHaveAttribute('href', '/api/public/designs/abc/sheet')
  expect(screen.getByRole('link', { name: 'Call Mostrar Pack' })).toBeInTheDocument()
})

it('a closed link says whose it is and why; a dropped connection offers Try again', async () => {
  const { unmount } = open(() => Promise.reject(new ApiError(410, { title: 'Mostrar Pack', detail: 'This design link has expired. Please ask us for a new one.' })))
  expect(await screen.findByText('This link has closed')).toBeInTheDocument()
  expect(screen.getByRole('banner')).toHaveTextContent('Mostrar Pack')
  expect(screen.getByText(/has expired/)).toBeInTheDocument()
  unmount()
  open(() => Promise.reject(new ApiError(500, { title: 'Internal error' })))
  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(screen.queryByText(/Internal error/)).toBeNull()
})
