import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { SystemPage } from '../system/SystemPage'
import { UsersSection } from './UsersSection'

// Task K.7: Settings → Users shows the places used and why a full company cannot add; only our team changes the number.
const api = vi.hoisted(() => ({ getUserOptions: vi.fn(), createUser: vi.fn(), getUserLimits: vi.fn(), setUserLimit: vi.fn() }))
const rights = vi.hoisted(() => ({ isSuperAdmin: false }))
vi.mock('./usersApi', async (real) => ({
  ...(await real<typeof import('./usersApi')>()), getUserOptions: api.getUserOptions, createUser: api.createUser, getUsers: async () => ({ items: [], total: 0, page: 1, pageSize: 25 }),
}))
vi.mock('../system/systemApi', async (real) => ({ ...(await real<typeof import('../system/systemApi')>()), getUserLimits: api.getUserLimits, setUserLimit: api.setUserLimit }))
vi.mock('../auth/permissions', async (real) => ({
  ...(await real<typeof import('../auth/permissions')>()), usePermission: () => true, usePermissions: () => ({ data: { isSuperAdmin: rights.isSuperAdmin, isFullAccess: true } }),
}))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))

function show(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '/users', element: <UsersSection /> }, { path: '/system/:section', element: <SystemPage /> }], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return userEvent.setup()
}
const used = (activeUsers: number, maxActiveUsers: number | null) =>
  api.getUserOptions.mockResolvedValue({ roles: [{ id: 5, name: 'Accounts', isFullAccess: false }], branches: [{ id: 1, name: 'Head office', code: 'HO', isActive: true }], activeUsers, maxActiveUsers })
beforeEach(() => { vi.clearAllMocks(); rights.isSuperAdmin = false; localStorage.clear() })

it('shows the places used, and nothing without a limit', async () => {
  used(4, 5)
  show('/users')
  expect(await screen.findByText('4 of 5 users')).toBeInTheDocument()
})

it('says nothing when there is no limit', async () => {
  used(40, null)
  show('/users')
  await screen.findByRole('option', { name: 'Accounts' })
  expect(screen.queryByText(/of .* users/)).toBeNull()
})

it('over the limit: says how many must go', async () => {
  used(7, 5)
  show('/users')
  expect(await screen.findByText('You have 7 active users and the limit is 5. Switch off 3 before adding one, or contact support.')).toBeInTheDocument()
})

it('full: the reason stands beside Add user, which still opens, and the form shows the refusal', async () => {
  used(5, 5)
  const refusal = 'You have used all 5 users. Switch one off, or contact support to add more.'
  api.createUser.mockRejectedValue(new ApiError(422, { detail: refusal }))
  const user = show('/users')
  expect(await screen.findByText('5 of 5 users. Switch one off, or contact support to add more.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Add user' }))
  await user.type(await screen.findByRole('textbox', { name: /^Full name/ }), 'Priya')
  await user.type(screen.getByRole('textbox', { name: /^Mobile/ }), '9847012345')
  await user.type(screen.getByRole('textbox', { name: /^Email/ }), 'priya@x.test')
  await user.type(screen.getByLabelText(/^Temporary password/), 'Welcome2026')
  await user.click(screen.getByRole('checkbox', { name: 'Accounts' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText(refusal)).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: /^Full name/ })).toHaveValue('Priya')
})

it('System: our team changes it, 1 to 1000 or empty, on the version last saved', async () => {
  rights.isSuperAdmin = true
  api.getUserLimits.mockResolvedValue([{ companyId: 1, company: 'Mostrar', activeUsers: 4, maxActiveUsers: 5, version: 3 }])
  api.setUserLimit.mockImplementation(async (_: number, input: { maxActiveUsers: number | null }) => ({ companyId: 1, company: 'Mostrar', activeUsers: 4, maxActiveUsers: input.maxActiveUsers, version: 4 }))
  const user = show('/system/user-limit')
  const box = await screen.findByRole('textbox', { name: /Most active users/ })
  expect(box).toHaveValue('5')
  await user.clear(box)
  await user.type(box, '1001')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Enter 1 to 1000, or leave empty for no limit.')).toBeInTheDocument()
  expect(api.setUserLimit).not.toHaveBeenCalled()
  await user.clear(box)
  await user.type(box, '8')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(api.setUserLimit).toHaveBeenCalledWith(1, { maxActiveUsers: 8, version: 3 }))
  await screen.findByText('User limit saved')
  await user.clear(box)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(api.setUserLimit).toHaveBeenLastCalledWith(1, { maxActiveUsers: null, version: 4 }))
})

it('System: changed by someone else meanwhile: what was typed stays, and the next Save goes through', async () => {
  rights.isSuperAdmin = true
  const limit = (maxActiveUsers: number, version: number) => ({ companyId: 1, company: 'Mostrar', activeUsers: 4, maxActiveUsers, version })
  api.getUserLimits.mockResolvedValue([limit(5, 3)])
  const user = show('/system/user-limit')
  const box = await screen.findByRole('textbox', { name: /Most active users/ })
  await user.clear(box)
  await user.type(box, '8')
  api.getUserLimits.mockResolvedValue([limit(6, 4)])
  api.setUserLimit.mockRejectedValueOnce(new ApiError(409, { detail: 'Changed.', code: 'stale' })).mockResolvedValue(limit(8, 5))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText(/changed it to 6 meanwhile/)).toBeInTheDocument()
  expect(box).toHaveValue('8')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(api.setUserLimit).toHaveBeenLastCalledWith(1, { maxActiveUsers: 8, version: 4 }))
})

it('System: the Owner gets no page and no box', () => {
  show('/system/user-limit')
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(api.getUserLimits).not.toHaveBeenCalled()
})
