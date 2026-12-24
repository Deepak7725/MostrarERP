import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { OrderPage } from './OrderPage'
import type { Order, OrderProgress } from './ordersApi'

const api = vi.hoisted(() => ({ getOrder: vi.fn(), updateOrder: vi.fn() }))
const refused = vi.hoisted(() => new Set<string>())
vi.mock('./ordersApi', async (real) => ({ ...(await real<typeof import('./ordersApi')>()), ...api, getOrderOptions: async () => ({
  statuses: [], people: [{ id: 2, name: 'Meena' }], canAssign: true,
  doers: { resume: 'Salesperson', receive: 'Accounts', jobCard: 'the Owner', job: 'the Owner', challan: 'the Owner', openChallan: 'the Owner', invoice: 'Accounts', planVisit: 'the Owner', openVisit: 'the Owner', refund: 'Accounts' },
}) }))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: (key: string) => !refused.has(key) }))

const progress: OrderProgress = { jobs: 1, jobsLeft: 0, jobId: null, challanId: null, installationId: null, installationDone: false, leftToBill: true, refundDue: 0 }
const order = (more: Partial<Order> = {}) => ({
  id: 7, number: 'SO/0007', orderDate: '2026-12-20', promisedDate: '2027-01-20', customerId: 8, customerName: 'Sri Lakshmi', customerCode: 'CU/0008', quotationId: 3, quotationNumber: 'QT/0003',
  quotationVersion: 2, placeOfSupply: '33', status: 'Ready', lines: [], charges: [], advanceRequired: 0, advanceReceived: 0, leftToReceive: 100, approvedDesign: null, shopDesign: null,
  totals: { gross: 100, discount: 0, taxable: 100, cgst: 9, sgst: 9, igst: 0, roundOff: 0, grandTotal: 118, isInterState: false, amountInWords: '' },
  createdAtUtc: '2026-12-20T05:00:00Z', canCancel: true, canEdit: true, canEditAll: false, assignedToId: 2, notes: null, installationRequired: false, progress, version: 1, ...more,
}) as unknown as Order

function open(o: Order) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  api.getOrder.mockResolvedValue(o)
  const router = createMemoryRouter([{ path: '/orders/:id', element: <OrderPage /> }, { path: '*', element: <p>Elsewhere</p> }], { initialEntries: ['/orders/7'] })
  render(
    <QueryClientProvider client={client}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), at: () => router.state.location.pathname + router.state.location.search }
}

beforeEach(() => {
  refused.clear()
  localStorage.clear()
  sessionStorage.clear()
  api.updateOrder.mockReset().mockResolvedValue(order())
})

describe('one order (task F.47)', () => {
  it('a Ready order offers New challan first', async () => {
    const { user, at } = open(order())
    await user.click(await screen.findByRole('button', { name: 'New challan' }))
    expect(at()).toBe('/dispatch/challans/new?orderId=7')
  })

  it('the challan is made already: the button opens it', async () => {
    const { user, at } = open(order({ progress: { ...progress, challanId: 5 } }))
    await user.click(await screen.findByRole('button', { name: 'Open challan' }))
    expect(at()).toBe('/dispatch/challans/5')
  })

  it.each([[4, 'Open job', '/job-cards/4'], [null, 'Open the board', '/production']] as const)('in production the main button goes to the work (task G.1)', async (jobId, name, path) => {
    const { user, at } = open(order({ status: 'InProduction', canInvoice: true, progress: { ...progress, jobsLeft: jobId ? 1 : 2, jobId } }))
    expect(await screen.findByText('Next:')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Make invoice' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name }))
    expect(at()).toBe(path)
  })

  it('without the right it says who it waits for, with no button of its own', async () => {
    refused.add('dispatch.delivery').add('billing.receipt')
    open(order())
    expect(await screen.findByText('Waiting for the Owner:')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New challan' })).toBeNull()
  })

  it('a cancelled order with money to give back opens its receipts', async () => {
    const { user } = open(order({ status: 'Cancelled', cancelReason: 'Shop closed', progress: { ...progress, refundDue: 500 } }))
    await user.click(await screen.findByRole('button', { name: 'Show receipts' }))
    expect(screen.getByRole('tab', { name: 'Receipts' })).toHaveAttribute('data-state', 'active')
  })

  it('after work started only the date and the installation can be put right; the rest is sent as it was', async () => {
    const { user } = open(order({ status: 'InProduction', notes: 'Call first' }))
    await user.click(await screen.findByRole('button', { name: /More/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    expect(screen.queryByRole('textbox', { name: 'Notes' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Salesperson' })).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: /Installation required/ }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.updateOrder).toHaveBeenCalledWith(7, expect.objectContaining({ installationRequired: true, assignedToId: 2, notes: 'Call first', version: 1 })))
  })

  it('the tick is locked once an installation is planned', async () => {
    const { user } = open(order({ status: 'Dispatched', installationRequired: true, progress: { ...progress, installationId: 3 } }))
    await user.click(await screen.findByRole('button', { name: /More/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    expect(screen.getByRole('checkbox', { name: /Installation required/ })).toBeDisabled()
  })

  it('the Design tab names the 3D design that was quoted, with a link only for who may open it', async () => {
    const o = order({ shopDesign: { id: 9, number: 'SD/0001', revision: 'B' } })
    const { user } = open(o)
    await user.click(await screen.findByRole('tab', { name: 'Design' }))
    expect(screen.getByText(/3D design SD\/0001 Rev B is what the customer approved/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open 3D design' })).toHaveAttribute('href', '/site-designs/9')
    expect(screen.queryByText('No approved design')).toBeNull()
    expect(screen.queryByText(/to see every design revision/)).toBeNull()
  })

  it('without the Site designer right there is no link', async () => {
    refused.add('design.site')
    const { user } = open(order({ shopDesign: { id: 9, number: 'SD/0001', revision: 'B' } }))
    await user.click(await screen.findByRole('tab', { name: 'Design' }))
    expect(screen.getByText(/3D design SD\/0001 Rev B/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open 3D design' })).toBeNull()
  })

  it.each(['Ready', 'Confirmed'] as const)('cancelling a %s order says what happens to the work', async (status) => {
    const { user } = open(order({ status }))
    await user.click(await screen.findByRole('button', { name: /More/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Cancel order' }))
    expect(await screen.findByRole('dialog', { name: 'Cancel this order' })).toBeInTheDocument()
    expect(screen.getByText(/the job cards stop where they are/)).toBeInTheDocument()
  })
})
