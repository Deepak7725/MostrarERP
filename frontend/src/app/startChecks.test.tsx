import { render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthGate } from '../features/auth/AuthGate'
import { SetupGate } from '../features/setup/SetupGate'
import { ToastProvider } from '../shared/ui'
import { createQueryClient } from './queryClient'
import { startChecks } from './startChecks'

// Task H.6: both checks are asked together, a loader shows meanwhile, and nothing opens before both have answered.

let answer: Record<string, (r: Response) => void>
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
beforeEach(() => {
  answer = {}
  vi.stubGlobal('fetch', vi.fn((url: string) => new Promise<Response>((resolve) => { answer[url] = resolve })))
})
afterEach(() => vi.unstubAllGlobals())

function open() {
  const client = createQueryClient()
  startChecks(client, '/')
  const router = createMemoryRouter([{ element: <SetupGate />, children: [
    { path: '/setup', element: <p>wizard</p> }, { path: '/login', element: <p>sign in</p> },
    { element: <AuthGate />, children: [{ path: '/', element: <p>app</p> }] },
  ] }])
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
}
const user = { id: 1, fullName: 'A', mustChangePassword: false }

it('asks both at the same time, once each, and shows the loader until both have answered', async () => {
  open()
  await waitFor(() => expect(Object.keys(answer).sort()).toEqual(['/api/auth/me', '/api/setup/status']))
  expect(screen.getByRole('status', { name: 'Starting Mostrar ERP' })).toBeInTheDocument()
  answer['/api/auth/me'](json(200, user))
  await new Promise((r) => setTimeout(r, 20))
  expect(screen.queryByText('app')).toBeNull() // signed in is not enough: setup has not answered
  answer['/api/setup/status'](json(404, {}))
  expect(await screen.findByText('app')).toBeInTheDocument()
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('setup first when it is not done, whatever the sign-in says', async () => {
  open()
  await waitFor(() => expect(answer['/api/setup/status']).toBeDefined())
  answer['/api/auth/me'](json(200, user))
  answer['/api/setup/status'](json(200, { setupRequired: true }))
  expect(await screen.findByText('wizard')).toBeInTheDocument()
})

it("asks nothing on a customer's 3D link", () => {
  startChecks(createQueryClient(), '/view/abc')
  expect(fetch).not.toHaveBeenCalled()
})
