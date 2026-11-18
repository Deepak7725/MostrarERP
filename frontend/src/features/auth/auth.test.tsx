import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { initials, safeNext } from './authApi'
import { LoginPage } from './LoginPage'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

function renderLogin(signInResponse: () => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/auth/me') return json(401, {})
      if (path === '/api/auth/refresh') return json(401, {})
      if (path === '/api/auth/sign-in') return signInResponse()
      return json(404, {})
    }),
  )
  const router = createMemoryRouter(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/change-password', element: <p>Change password page</p> },
      { path: '/quotations', element: <p>Quotations page</p> },
    ],
    { initialEntries: ['/login?next=%2Fquotations'] },
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

const user = (mustChangePassword: boolean) => ({
  id: 2,
  fullName: 'Lakshmi Narayanan',
  email: 'owner@mostrarpack.com',
  mobile: '9847012345',
  isSuperAdmin: false,
  mustChangePassword,
  companyName: 'Mostrar Pack',
  branchName: 'Head office',
  roles: ['Owner'],
})

describe('LoginPage', () => {
  it('asks for both fields before calling the server', async () => {
    const u = userEvent.setup()
    renderLogin(() => json(200, user(false)))
    await u.click(await screen.findByRole('button', { name: /^sign in$/i }))

    expect(await screen.findByText('Enter your email or mobile number.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
  })

  it('shows the server message and clears the password when refused', async () => {
    const u = userEvent.setup()
    renderLogin(() => json(401, { status: 401, detail: 'Too many tries. Try again in 15 minutes.', code: 'locked' }))
    await u.type(await screen.findByLabelText(/email or mobile number/i), 'owner@mostrarpack.com')
    await u.type(screen.getByLabelText(/^password/i), 'Wrong#2026')
    await u.click(screen.getByRole('button', { name: /^sign in$/i }))

    expect(await screen.findByText('Too many tries. Try again in 15 minutes.')).toBeInTheDocument()
    expect(screen.getByText('Account locked')).toBeInTheDocument()
    expect(screen.getByLabelText(/^password/i)).toHaveValue('')
  })

  it('goes to the password page first when the password must be changed', async () => {
    const u = userEvent.setup()
    renderLogin(() => json(200, user(true)))
    await u.type(await screen.findByLabelText(/email or mobile number/i), '98470 12345')
    await u.type(screen.getByLabelText(/^password/i), 'Owner#2026')
    await u.click(screen.getByRole('button', { name: /^sign in$/i }))

    expect(await screen.findByText('Change password page')).toBeInTheDocument()
  })

  it('returns to the page the user wanted', async () => {
    const u = userEvent.setup()
    renderLogin(() => json(200, user(false)))
    await u.type(await screen.findByLabelText(/email or mobile number/i), 'owner@mostrarpack.com')
    await u.type(screen.getByLabelText(/^password/i), 'Owner#2026')
    await u.click(screen.getByRole('button', { name: /^sign in$/i }))

    expect(await screen.findByText('Quotations page')).toBeInTheDocument()
  })

  it('explains what to do about a forgotten password', async () => {
    const u = userEvent.setup()
    renderLogin(() => json(200, user(false)))
    await u.click(await screen.findByRole('button', { name: /forgot password/i }))
    expect(screen.getByText('Ask your Owner')).toBeInTheDocument()
  })
})

describe('auth helpers', () => {
  it('only returns to pages inside the app', () => {
    expect(safeNext('/quotations?status=draft')).toBe('/quotations?status=draft')
    expect(safeNext('//evil.example')).toBe('/')
    expect(safeNext('https://evil.example')).toBe('/')
    expect(safeNext('/login')).toBe('/')
    expect(safeNext(null)).toBe('/')
  })

  it('makes avatar initials', () => {
    expect(initials('Lakshmi Narayanan')).toBe('LN')
    expect(initials('  Deepak  ')).toBe('DE')
    expect(initials('A B C')).toBe('AC')
  })
})
