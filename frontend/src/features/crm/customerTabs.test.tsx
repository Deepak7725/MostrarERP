import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { CustomerPage } from './CustomerPage'
import type { Customer } from './customersApi'

const api = vi.hoisted(() => ({ getOrders: vi.fn(), getInvoices: vi.fn() }))
const refused = vi.hoisted(() => new Set<string>())
vi.mock('./customersApi', async (real) => ({ ...(await real<typeof import('./customersApi')>()), getCustomer: async () => customer }))
vi.mock('../orders/ordersApi', async (real) => ({
  ...(await real<typeof import('../orders/ordersApi')>()), getOrders: api.getOrders, getOrderOptions: async () => ({ statuses: [{ key: 'Ready', name: 'Ready' }], people: [], canAssign: false }),
}))
vi.mock('../invoices/invoicesApi', async (real) => ({ ...(await real<typeof import('../invoices/invoicesApi')>()), getInvoices: api.getInvoices, getInvoiceStatuses: async () => [] }))
vi.mock('../auth/permissions', async (real) => ({
  ...(await real<typeof import('../auth/permissions')>()), usePermission: (screen: string) => !refused.has(screen), usePermissions: () => ({ data: undefined }), useWho: () => () => 'Accounts',
}))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))

const customer = {
  id: 8, code: 'CU/0008', businessName: 'Sri Lakshmi & Sons', isActive: true, contacts: [], showrooms: [], canEdit: false, assignedTo: 'Meena', paymentTermDays: 30, createdAtUtc: '2026-12-01T05:00:00Z',
} as unknown as Customer
const order = {
  id: 7, number: 'SO/0007', orderDate: '2026-11-20', promisedDate: '2026-12-10', customerName: customer.businessName, assignedTo: 'Meena', quotationNumber: 'QT/0003',
  grandTotal: 118000, advanceRequired: 0, isLate: true, status: 'Ready',
}
const invoice = {
  id: 5, number: 'INV/0005', invoiceDate: '2026-12-12', dueDate: '2027-01-11', customerName: customer.businessName, orderNumber: 'SO/0007', grandTotal: 118000, balance: 18000, status: 'PartPaid',
}

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '/customers/:id', element: <CustomerPage /> }], { initialEntries: ['/customers/8'] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return userEvent.setup()
}
const tabs = async () => (await screen.findAllByRole('tab')).map((t) => t.textContent)

beforeEach(() => {
  localStorage.clear()
  refused.clear()
  refused.add('billing.outstanding')
  api.getOrders.mockReset().mockResolvedValue({ items: [order], total: 134 })
  api.getInvoices.mockReset().mockResolvedValue({ items: [invoice], total: 1 })
})

it('shows the orders and invoices of this customer only, and says when there are more', async () => {
  const user = open()
  expect((await tabs()).slice(4, 8)).toEqual(['Quotations', 'Orders', 'Invoices', 'Receipts'])

  await user.click(screen.getByRole('tab', { name: 'Orders' }))
  const orders = within(await screen.findByRole('tabpanel', { name: 'Orders' }))
  expect(await orders.findByRole('link', { name: 'SO/0007' })).toHaveAttribute('href', '/orders/7')
  expect(orders.getByText('Late')).toBeInTheDocument()
  expect(orders.getByText(/First 1 of 134 shown/)).toBeInTheDocument()
  expect(orders.getByRole('link', { name: 'Open the full list' })).toHaveAttribute('href', '/orders?search=Sri%20Lakshmi%20%26%20Sons')
  expect(api.getOrders.mock.calls[0][0]).toMatchObject({ customerId: '8', status: 'all' })

  await user.click(screen.getByRole('tab', { name: 'Invoices' }))
  const invoices = within(await screen.findByRole('tabpanel', { name: 'Invoices' }))
  expect(await invoices.findByRole('link', { name: 'INV/0005' })).toBeInTheDocument()
  expect(invoices.getByText('SO/0007')).toBeInTheDocument()
  expect(invoices.queryByText(/shown/)).toBeNull()
  expect(api.getInvoices.mock.calls[0][0]).toMatchObject({ customerId: '8', orderId: '' })
})

it('has no Orders or Invoices tab for a person without the right', async () => {
  const { SCREENS } = await import('../auth/permissions')
  refused.add(SCREENS.orders).add(SCREENS.invoices)
  open()
  const shown = await tabs()
  expect(shown).toContain('Quotations')
  expect(shown).not.toContain('Orders')
  expect(shown).not.toContain('Invoices')
  expect(api.getOrders).not.toHaveBeenCalled()
  expect(api.getInvoices).not.toHaveBeenCalled()
})
