import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { OrderPage } from './OrderPage'
import { dispatchOptionsKey } from '../dispatch/dispatchApi'
import type { Order } from './ordersApi'

const api = vi.hoisted(() => ({ getOrder: vi.fn() }))
const dispatch = vi.hoisted(() => ({ getDispatchOptions: vi.fn() }))
const refused = vi.hoisted(() => new Set<string>())
vi.mock('./ordersApi', async (real) => ({ ...(await real<typeof import('./ordersApi')>()), ...api, getOrderOptions: async () => ({ statuses: [], people: [], canAssign: false }) }))
vi.mock('../dispatch/dispatchApi', async (real) => ({ ...(await real<typeof import('../dispatch/dispatchApi')>()), ...dispatch }))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: (key: string) => !refused.has(key) }))

const order = (more: Partial<Order> = {}) => ({
  id: 7, number: 'SO/0007', orderDate: '2026-12-20', promisedDate: '2027-01-20', customerId: 8, customerName: 'Sri Lakshmi', customerCode: 'CU/0008', quotationId: 3, quotationNumber: 'QT/0003',
  quotationVersion: 2, placeOfSupply: '33', status: 'Ready', lines: [], charges: [], advanceRequired: 0, advanceReceived: 0, leftToReceive: 100, approvedDesign: null, shopDesign: null,
  totals: { gross: 100, discount: 0, taxable: 100, cgst: 9, sgst: 9, igst: 0, roundOff: 0, grandTotal: 118, isInterState: false, amountInWords: '' },
  createdAtUtc: '2026-12-20T05:00:00Z', canCancel: true, version: 1, ...more,
}) as unknown as Order

let client: QueryClient

function open(o: Order) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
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
  dispatch.getDispatchOptions.mockReset().mockResolvedValue({ canNewChallan: true })
})

describe('one order (task F.47)', () => {
  it('a Ready order offers New challan first', async () => {
    const { user, at } = open(order())
    await user.click(await screen.findByRole('button', { name: 'New challan' }))
    expect(at()).toBe('/dispatch/challans/new?orderId=7')
  })

  it('no New challan while nothing is packed', async () => {
    dispatch.getDispatchOptions.mockResolvedValue({ canNewChallan: false })
    open(order())
    await screen.findByRole('button', { name: 'Receive payment' })
    await waitFor(() => expect(client.getQueryData(dispatchOptionsKey(7))).toEqual({ canNewChallan: false }))
    expect(screen.queryByRole('button', { name: 'New challan' })).toBeNull()
  })

  it.each([['before Ready', { status: 'InProduction' }, null], ['without the Dispatch right', {}, 'dispatch.delivery']] as const)('does not even ask %s', async (_, more, right) => {
    if (right) refused.add(right)
    open(order(more))
    await screen.findByRole('button', { name: 'Receive payment' })
    expect(dispatch.getDispatchOptions).not.toHaveBeenCalled()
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
