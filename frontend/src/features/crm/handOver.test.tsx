import { expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { AccountCard } from '../collections/AccountCard'
import { CustomerFormPage } from './CustomerFormPage'

// Task J.2: a customer handed over takes the open work along; the form says so before Save.
const updateCustomer = vi.hoisted(() => vi.fn(async () => ({})))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 1, fullName: 'Owner' }) }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: () => false }))
vi.mock('./customersApi', async (real) => ({
  ...(await real<typeof import('./customersApi')>()), updateCustomer,
  getCustomerOptions: async () => ({ people: [{ id: 2, name: 'Ravi' }, { id: 3, name: 'Priya' }], canAssign: true, defaultStateCode: '33' }),
  getCustomer: async () => ({
    id: 7, code: 'CU/0007', businessName: 'Ruby Jewels', gstin: null, pan: null, addressLine1: 'Main Road', addressLine2: null, city: 'Salem', pinCode: null, stateCode: '33',
    assignedToId: 2, assignedTo: 'Ravi', paymentTermDays: 30, notes: null, isActive: true, createdAtUtc: '2026-12-01T00:00:00Z', createdBy: null, canEdit: true, version: 4, contacts: [], showrooms: [],
  }),
}))
vi.mock('../collections/collectionsApi', async (real) => ({
  ...(await real<typeof import('../collections/collectionsApi')>()),
  getAccount: async () => ({
    customerId: 7, customerName: 'Ruby Jewels', owed: 300, overdue: 0, credit: 0,
    openInvoices: [1, 2].map((id) => ({ id, number: `INV/${id}`, invoiceDate: '2026-12-01', dueDate: '2026-12-31', grandTotal: 150, balance: 150, daysOverdue: 0, canOpen: id === 1 })),
  }),
}))

function show(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const refreshed = vi.spyOn(client, 'invalidateQueries')
  const router = createMemoryRouter([
    { path: '/customers/:id/edit', element: <CustomerFormPage /> }, { path: '/customers/:id', element: <p>Saved page</p> }, { path: '/money', element: <AccountCard customerId={7} /> },
  ], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return { user: userEvent.setup(), everythingRefreshed: () => refreshed.mock.calls.some(([filter]) => filter === undefined) }
}

it('says what will move only while another salesperson is chosen, and reads every list again after Save', async () => {
  const { user, everythingRefreshed } = show('/customers/7/edit')
  const box = await screen.findByRole('combobox', { name: /^Salesperson/ })
  expect(box).toHaveAccessibleDescription('Who looks after this customer.')
  await user.selectOptions(box, 'Priya')
  expect(box).toHaveAccessibleDescription("Priya also takes over this customer's open work: designs, quotations, orders, job cards, deliveries and draft invoices. Raised invoices stay as Ravi's sales.")
  await user.selectOptions(box, 'Ravi')
  expect(box).toHaveAccessibleDescription('Who looks after this customer.')
  await user.selectOptions(box, 'Priya')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByText('Saved page')
  expect(updateCustomer).toHaveBeenCalledWith(7, expect.objectContaining({ assignedToId: 3, version: 4 }))
  await waitFor(() => expect(everythingRefreshed()).toBe(true))
})

it('an invoice this person may not open is a plain number, not a dead link', async () => {
  show('/money')
  expect(await screen.findByRole('link', { name: 'INV/1' })).toHaveAttribute('href', '/invoices/1')
  expect(screen.getByText(/INV\/2/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'INV/2' })).toBeNull()
})
