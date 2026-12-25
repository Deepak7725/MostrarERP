import { expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { InvoicePage } from './InvoicePage'
import type { InvoiceLine } from './invoicesApi'

const api = vi.hoisted(() => ({ getInvoice: vi.fn() }))
vi.mock('./invoicesApi', async (real) => ({ ...(await real<typeof import('./invoicesApi')>()), ...api, getInvoiceStatuses: async () => [] }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: () => false, useWho: () => () => 'Accounts' }))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))

const line = (salesOrderLineId: number, description: string, rate: number, more: Partial<InvoiceLine> = {}) => ({
  salesOrderLineId, description, rate, isCharge: false, details: null, unit: 'Nos', hsnCode: '4421', hsnFromOrder: true, ordered: 2, leftToBill: 2, quantity: 2, sent: null,
  discountPercent: 0, gstPercent: 18, taxable: rate, gst: 0, amount: rate, ...more,
})

async function raiseBox(lines: ReturnType<typeof line>[]) {
  api.getInvoice.mockResolvedValue({
    id: 5, number: null, invoiceDate: '2026-12-20', dueDate: '2027-01-20', customerId: 8, customerName: 'Sri Lakshmi', customerGstin: null, orderId: 12, orderNumber: 'SO/0012', shipTo: null,
    placeOfSupply: '33', status: 'Draft', lines, totals: { isInterState: false, taxable: 0, cgst: 0, sgst: 0, igst: 0, roundOff: 0, grandTotal: 0, amountInWords: '' }, advances: [], advanceAvailable: 0,
    payments: [], balance: 0, creditAvailable: 0, creditNotes: [], canEdit: true, canRaise: true, version: 1,
  })
  const router = createMemoryRouter([{ path: '/invoices/:id', element: <InvoicePage /> }], { initialEntries: ['/invoices/5'] })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Raise invoice' }))
  return within(await screen.findByRole('dialog'))
}

it('names the items billed at ₹0 before raising, and stops nothing (task J.1)', async () => {
  const box = await raiseBox([line(1, 'Ring tray', 0), line(2, 'Counter', 100), line(3, 'Bust', 0, { quantity: 0 }), line(4, 'Transport', 0, { isCharge: true })])
  expect(box.getByText('Billed at ₹0')).toBeInTheDocument()
  expect(box.getByText('Ring tray. Raise it only if you are giving this free.')).toBeInTheDocument()
  expect(box.getByRole('button', { name: 'Raise invoice' })).toBeEnabled()
  expect(box.queryByRole('checkbox')).toBeNull()
})

it('says nothing about free items when all have a price', async () => {
  const box = await raiseBox([line(1, 'Ring tray', 100, { discountPercent: 100 })])
  expect(box.queryByText('Billed at ₹0')).toBeNull()
})
