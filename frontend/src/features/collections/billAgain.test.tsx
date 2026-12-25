import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ToastProvider } from '../../shared/ui'
import { InvoicePage } from '../invoices/InvoicePage'
import type { Invoice } from '../invoices/invoicesApi'
import { CreditNoteDialog } from './CollectionDialogs'
import { CreditNotePage } from './CreditNotePage'

// Task H.4: a wrong paid invoice is credited, billed again, and paid with the credit.
const api = vi.hoisted(() => ({ createCreditNote: vi.fn(), getCreditNote: vi.fn(), getCreditable: vi.fn(), getInvoice: vi.fn(), createInvoice: vi.fn(), getOrder: vi.fn(), applyCredit: vi.fn() }))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: () => true, useWho: () => () => 'Accounts' }))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))
vi.mock('./collectionsApi', async (real) => ({ ...(await real<typeof import('./collectionsApi')>()), createCreditNote: api.createCreditNote, getCreditNote: api.getCreditNote, getCreditable: api.getCreditable }))
vi.mock('../invoices/invoicesApi', async (real) => ({
  ...(await real<typeof import('../invoices/invoicesApi')>()), getInvoice: api.getInvoice, createInvoice: api.createInvoice, applyCredit: api.applyCredit, getInvoiceStatuses: async () => [],
}))
vi.mock('../orders/ordersApi', async (real) => ({ ...(await real<typeof import('../orders/ordersApi')>()), getOrder: api.getOrder, getOrderOptions: async () => ({ people: [], statuses: [], canAssign: false, doers: { receive: 'Accounts', invoice: 'Accounts' } }) }))

const totals = { isInterState: false, taxable: 100, cgst: 9, sgst: 9, igst: 0, roundOff: 0, grandTotal: 118, amountInWords: '' }
const inv = (more: Partial<Invoice> = {}) => ({
  id: 1, number: 'INV/1', status: 'Raised', invoiceDate: '2026-12-01', dueDate: '2026-12-31', customerId: 3, customerName: 'Ruby', orderId: 7, orderNumber: 'SO/7', placeOfSupply: '33',
  lines: [], totals, advances: [], payments: [], creditNotes: [], balance: 118, creditAvailable: 0, advanceAvailable: 0, version: 2, ...more,
}) as unknown as Invoice
const note = { id: 5, number: 'CN/5', noteDate: '2026-12-20', invoiceId: 1, invoiceNumber: 'INV/1', customerId: 3, customerName: 'Ruby', reason: 'Wrong', status: 'Issued', lines: [], totals, applied: 0, billAgain: true, creditLeft: 118, paidBack: 0, version: 1 }

function show(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '/x/:id', element: page }, { path: '*', element: <p>Elsewhere</p> }], { initialEntries: ['/x/1'] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return { user: userEvent.setup(), at: () => router.state.location.pathname }
}

beforeEach(() => {
  localStorage.clear()
  for (const call of Object.values(api)) call.mockReset()
  api.getCreditable.mockResolvedValue([{ invoiceLineId: 8, description: 'Counter', unit: 'Nos', billed: 4, left: 4, rate: 100, discountPercent: 0, gstPercent: 18 }])
})

it.each([true, false])('the tick is sent as it stands (%s), and starts empty', async (tick) => {
  api.createCreditNote.mockResolvedValue(note)
  const { user } = show(<CreditNoteDialog inv={inv()} onClose={() => {}} onDone={() => {}} />)
  await user.type(await screen.findByLabelText('Credit back on Counter'), '4')
  await user.type(screen.getByRole('textbox', { name: /^Reason/ }), 'Wrong rate')
  if (tick) await user.click(screen.getByRole('checkbox', { name: /^Bill these goods again/ }))
  await user.click(screen.getByRole('button', { name: 'Make credit note' }))
  await waitFor(() => expect(api.createCreditNote.mock.calls[0]?.[0]).toMatchObject({ billAgain: tick, lines: [{ invoiceLineId: 8, quantity: 4 }] }))
})

it('an invoice that is credited in full offers nothing impossible', async () => {
  api.getCreditable.mockResolvedValue([{ invoiceLineId: 8, description: 'Counter', unit: 'Nos', billed: 4, left: 0, rate: 100, discountPercent: 0, gstPercent: 18 }])
  show(<CreditNoteDialog inv={inv()} onClose={() => {}} onDone={() => {}} />)
  expect(await screen.findByText('Everything on this invoice is credited back already.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Make credit note' })).toBeDisabled()
})

it('after the credit note the main button makes the new invoice', async () => {
  api.getCreditNote.mockResolvedValue(note)
  api.getInvoice.mockResolvedValue(inv({ status: 'Paid', balance: 0 }))
  api.getOrder.mockResolvedValue({ id: 7, status: 'Dispatched', canInvoice: true, progress: { leftToBill: true } })
  api.createInvoice.mockResolvedValue({ id: 12 })
  const { user, at } = show(<CreditNotePage />)
  await user.click(await screen.findByRole('button', { name: 'Make invoice' }))
  await waitFor(() => expect(at()).toBe('/invoices/12'))
  expect(api.createInvoice).toHaveBeenCalledWith(7)
})

it('the new invoice takes the credit first; Receive payment stays beside it', async () => {
  api.getInvoice.mockResolvedValue(inv({ canReceivePayment: true, canUseCredit: true, creditAvailable: 500 }))
  api.applyCredit.mockResolvedValue(inv({ status: 'Paid', balance: 0, version: 3 }))
  const { user } = show(<InvoicePage />)
  expect(await screen.findByText(/use ₹118.00 of the customer's credit for the balance/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Receive payment' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Use credit' }))
  expect(await screen.findByRole('spinbutton', { name: /^Amount/ })).toHaveValue(118)
  await user.click(screen.getAllByRole('button', { name: 'Use credit' }).at(-1)!)
  await waitFor(() => expect(api.applyCredit).toHaveBeenCalledWith(1, 118, 2))
})

it('advances without a receipt, and the same receipt twice, all show with their link', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const advance = { receiptId: 3, receiptNumber: 'REC/3', receiptDate: '2026-12-01', amount: 10, isCredit: false, creditNoteId: null }
  api.getInvoice.mockResolvedValue(inv({ advances: [advance, { ...advance, isCredit: true, amount: 20 }, { ...advance, receiptId: null, receiptNumber: 'CN/4', creditNoteId: 4, isCredit: true, amount: 30 }] }))
  show(<InvoicePage />)
  const list = await screen.findByLabelText('Totals')
  expect([...list.querySelectorAll('dt')].map((t) => t.textContent)).toEqual(expect.arrayContaining(['Advance REC/3', 'Credit used REC/3', 'Credit used CN/4']))
  expect(screen.getByRole('link', { name: 'CN/4' })).toHaveAttribute('href', '/credit-notes/4')
  expect(errors.mock.calls.filter(([text]) => String(text).includes('key'))).toEqual([])
  errors.mockRestore()
})
