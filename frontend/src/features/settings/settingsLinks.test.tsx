import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { ReceivePaymentDialog } from '../collections/CollectionDialogs'
import { InvoicePage } from '../invoices/InvoicePage'
import { PaySupplierDialog } from '../payables/PayablesDialogs'
import { ReceiveDialog } from '../receipts/ReceiptDialogs'

// Task F.48: a refusal about GSTIN, HSN or the bank account leads to the right Settings page, for those who may change it.
const raiseInvoice = vi.hoisted(() => vi.fn())
const rights = vi.hoisted(() => ({ edit: true }))
const options = { modes: [{ id: 2, name: 'UPI' }], cashModeIds: [1], bankAccounts: [] }
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: () => rights.edit }))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))
vi.mock('../receipts/receiptsApi', async (real) => ({ ...(await real<typeof import('../receipts/receiptsApi')>()), getReceiptOptions: async () => options }))
vi.mock('../collections/collectionsApi', async (real) => ({ ...(await real<typeof import('../collections/collectionsApi')>()), getAccount: async () => ({ customerId: 3, customerName: 'Ruby', owed: 100, overdue: 0, credit: 0, openInvoices: [] }) }))
vi.mock('../payables/payablesApi', async (real) => ({
  ...(await real<typeof import('../payables/payablesApi')>()), getPaymentOptions: async () => options, getSupplierAccount: async () => ({ supplierId: 4, supplier: 'Sri Board', owed: 0, overdue: 0, openBills: [] }),
}))
vi.mock('../invoices/invoicesApi', async (real) => ({
  ...(await real<typeof import('../invoices/invoicesApi')>()), raiseInvoice, getInvoiceStatuses: async () => [],
  getInvoice: async () => ({
    id: 6, number: null, status: 'Draft', customerId: 3, customerName: 'Ruby', orderId: 7, orderNumber: 'SO/7', invoiceDate: '2026-12-01', dueDate: '2026-12-31', placeOfSupply: '33', lines: [], advances: [], payments: [], creditNotes: [],
    totals: { taxable: 100, cgst: 9, sgst: 9, igst: 0, roundOff: 0, grandTotal: 118, isInterState: false, amountInWords: '' }, advanceAvailable: 0, balance: 118, creditAvailable: 0, canEdit: true, canRaise: true, version: 1,
  }),
}))

function show(element: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '/invoices/:id', element }], { initialEntries: ['/invoices/6'] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return userEvent.setup()
}
beforeEach(() => { rights.edit = true; localStorage.clear() })

const GSTIN = 'Add the company GSTIN in Settings → Company first.'
const HSN = 'Every line needs an HSN/SAC code before the invoice is raised. Type it on the line. The codes are in Settings → Tax.'
it.each([[GSTIN, 'Settings → Company', '/settings/company'], [HSN, 'Settings → Tax', '/settings/tax']])('raise refused: %s', async (detail, name, href) => {
  raiseInvoice.mockRejectedValue(new ApiError(422, { detail }))
  const user = show(<InvoicePage />)
  await user.click(await screen.findByRole('button', { name: 'Raise invoice' }))
  await user.click((await screen.findAllByRole('button', { name: 'Raise invoice' })).at(-1)!)
  const link = await screen.findByRole('link', { name: new RegExp(name) })
  expect(link).toHaveAttribute('href', href)
  expect(link).toHaveAttribute('target', '_blank') // the box and what was typed stay open
})

it('without the right: no dead link, but who to ask', async () => {
  rights.edit = false
  raiseInvoice.mockRejectedValue(new ApiError(422, { detail: GSTIN }))
  const user = show(<InvoicePage />)
  await user.click(await screen.findByRole('button', { name: 'Raise invoice' }))
  await user.click((await screen.findAllByRole('button', { name: 'Raise invoice' })).at(-1)!)
  expect(await screen.findByText(`${GSTIN} Ask your Owner.`)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Settings/ })).toBeNull()
})

it.each([
  ['receipt on an order', <ReceiveDialog key="1" orderId={5} orderNumber="SO/5" maxAmount={100} onClose={() => {}} />],
  ['payment from a customer', <ReceivePaymentDialog key="2" customerId={3} onClose={() => {}} />],
  ['payment to a supplier', <PaySupplierDialog key="3" supplierId={4} onClose={() => {}} />],
])('%s: no bank account set up yet, so the box says where to add one', async (_, dialog) => {
  const user = show(dialog)
  await screen.findByRole('option', { name: 'UPI' })
  await user.selectOptions(screen.getByRole('combobox', { name: /^Paid by/ }), 'UPI')
  expect(await screen.findByRole('link', { name: /Settings → Company/ })).toHaveAttribute('href', '/settings/company')
})
