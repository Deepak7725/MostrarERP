import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { apiFetch } from '../../shared/api/http'
import { Input, LeaveGuard, ToastProvider } from '../../shared/ui'
import { AuthGate } from './AuthGate'
import { useSession } from './useSession'

// Task F.27: the session ends while a page holds unsaved changes.

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const user = { id: 2, fullName: 'Lakshmi Narayanan', email: 'owner@mostrarpack.com', mobile: null, isSuperAdmin: false, mustChangePassword: false, companyName: 'Mostrar Pack', branchName: null, roles: ['Owner'] }

afterEach(() => vi.unstubAllGlobals())

function FormPage() {
  const [text, setText] = useState('')
  const me = useSession() // threw "only for screens inside the signed-in area" before
  return (
    <>
      <p>{me.fullName}</p>
      <LeaveGuard when={text !== ''} />
      <Input aria-label="Notes" value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={() => void apiFetch('/api/save', { body: {} }).catch(() => undefined)}>Save</button>
    </>
  )
}

async function open() {
  let ended = false
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (path === '/api/auth/me') return json(200, user)
    if (path === '/api/auth/sign-in') { ended = false; return json(200, user) }
    if (path === '/api/save') return ended ? json(401, {}) : json(200, {})
    return json(401, {})
  }))
  const router = createMemoryRouter([
    { element: <AuthGate />, children: [{ path: '/form', element: <FormPage /> }] },
    { path: '/login', element: <p>Sign-in page</p> },
  ], { initialEntries: ['/form'] })
  render(<QueryClientProvider client={new QueryClient()}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  const box = await screen.findByLabelText('Notes')
  return { u: userEvent.setup(), box, end: () => { ended = true } }
}

describe('the session ends', () => {
  it('asks for the password over the page, and keeps what was typed', async () => {
    const { u, box, end } = await open()
    await u.type(box, 'Two counters')
    end()
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await u.type(await screen.findByLabelText(/Password for Lakshmi/), 'Owner#2026')
    await u.click(screen.getByRole('button', { name: 'Sign in' }))
    await vi.waitFor(() => expect(screen.queryByLabelText(/Password for/)).toBeNull())
    expect(screen.getByLabelText('Notes')).toHaveValue('Two counters')
  })

  it('goes to the sign-in page when the person leaves without saving, without asking twice', async () => {
    const { u, box, end } = await open()
    await u.type(box, 'x')
    end()
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await u.click(await screen.findByRole('button', { name: 'Leave without saving' }))
    expect(await screen.findByText('Sign-in page')).toBeInTheDocument()
  })

  it('goes straight to the sign-in page when nothing is unsaved', async () => {
    const { u, end } = await open()
    end()
    await u.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Sign-in page')).toBeInTheDocument()
  })
})
