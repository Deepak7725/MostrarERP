import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { CreditNoteDialog, ReceivePaymentDialog } from '../collections/CollectionDialogs'
import type { Invoice } from '../invoices/invoicesApi'
import { PaySupplierDialog } from '../payables/PayablesDialogs'

// Task F.48: rows left at zero are not sent, so the server's row number is not the row on the screen.
const api = vi.hoisted(() => ({ receivePayment: vi.fn(), paySupplier: vi.fn(), createCreditNote: vi.fn(), getAccount: vi.fn() }))
const options = { modes: [{ id: 1, name: 'Cash' }], cashModeIds: [1], bankAccounts: [] }
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('./receiptsApi', async (real) => ({ ...(await real<typeof import('./receiptsApi')>()), getReceiptOptions: async () => options }))
const line = (id: number, description: string) => ({ invoiceLineId: id, description, unit: 'Nos', billed: 4, left: 4, rate: 100, gstPercent: 18 })
vi.mock('../collections/collectionsApi', async (real) => ({
  ...(await real<typeof import('../collections/collectionsApi')>()), getAccount: api.getAccount, receivePayment: api.receivePayment, createCreditNote: api.createCreditNote,
  getCreditable: async () => [line(8, 'Counter'), line(9, 'Tray')],
}))
const open = (id: number) => ({ id, number: `INV/${id}`, billNo: `SB-${id}`, invoiceDate: '2026-11-01', billDate: '2026-11-01', dueDate: '2026-12-01', grandTotal: 100, balance: 100, daysOverdue: 0 })
vi.mock('../payables/payablesApi', async (real) => ({
  ...(await real<typeof import('../payables/payablesApi')>()), paySupplier: api.paySupplier, getPaymentOptions: async () => options,
  getSupplierAccount: async () => ({ supplierId: 4, supplier: 'Sri Board', owed: 200, overdue: 0, openBills: [open(1), open(2)] }),
}))
const account = (...ids: number[]) => ({ customerId: 3, customerName: 'Ruby Jewels', owed: 200, overdue: 0, credit: 0, openInvoices: ids.map(open) })
const refuse = (key: string) => new ApiError(400, { errors: { [key]: ['Only ₹40.00 is owed on it.'] } })

function show(dialog: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><ToastProvider><MemoryRouter>{dialog}</MemoryRouter></ToastProvider></QueryClientProvider>)
  return userEvent.setup()
}
/** Pays 100 against the second row only; the first stays at zero. */
async function paySecond(user: ReturnType<typeof userEvent.setup>, first: string, second: string, button: string) {
  await user.type(await screen.findByLabelText(/^Amount/), '100')
  await screen.findByRole('option', { name: 'Cash' })
  await user.selectOptions(screen.getByRole('combobox', { name: /^Paid by/ }), 'Cash')
  await user.clear(await screen.findByLabelText(first))
  await user.type(screen.getByLabelText(second), '100')
  await user.click(screen.getByRole('button', { name: button }))
}

beforeEach(() => {
  localStorage.clear()
  Object.values(api).forEach((f) => f.mockReset())
  api.getAccount.mockResolvedValue(account(1, 2))
})

it.each(['allocations[0].amount', 'allocations[0].invoiceId'])('receive payment: %s is the invoice that was sent, also when the first has left the list', async (key) => {
  api.receivePayment.mockRejectedValue(refuse(key))
  const user = show(<ReceivePaymentDialog customerId={3} onClose={() => {}} />)
  await screen.findByLabelText('Pay now on INV/1')
  api.getAccount.mockResolvedValue(account(2)) // the first one was paid meanwhile
  await paySecond(user, 'Pay now on INV/1', 'Pay now on INV/2', 'Save receipt')
  await waitFor(() => expect(screen.queryByLabelText('Pay now on INV/1')).toBeNull())
  expect(screen.getByLabelText('Pay now on INV/2')).toHaveAccessibleDescription('Only ₹40.00 is owed on it.')
})

it('receive payment: the zero row above stays clean', async () => {
  api.receivePayment.mockRejectedValue(refuse('allocations[0].amount'))
  const user = show(<ReceivePaymentDialog customerId={3} onClose={() => {}} />)
  await paySecond(user, 'Pay now on INV/1', 'Pay now on INV/2', 'Save receipt')
  await waitFor(() => expect(screen.getByLabelText('Pay now on INV/2')).toBeInvalid())
  expect(screen.getByLabelText('Pay now on INV/1')).toBeValid()
})

it('pay supplier: the error is on the bill that was paid', async () => {
  api.paySupplier.mockRejectedValue(refuse('allocations[0].amount'))
  const user = show(<PaySupplierDialog supplierId={4} onClose={() => {}} />)
  await paySecond(user, 'Pay now on SB-1', 'Pay now on SB-2', 'Save payment')
  await waitFor(() => expect(screen.getByLabelText('Pay now on SB-2')).toBeInvalid())
  expect(screen.getByLabelText('Pay now on SB-1')).toBeValid()
})

it('credit note: the error is on the line that was credited', async () => {
  api.createCreditNote.mockRejectedValue(refuse('lines[0].quantity'))
  const user = show(<CreditNoteDialog inv={{ id: 1, number: 'INV/1' } as Invoice} onClose={() => {}} onDone={() => {}} />)
  await user.type(await screen.findByLabelText('Credit back on Tray'), '1')
  await user.type(screen.getByRole('textbox', { name: /^Reason/ }), 'Returned')
  await user.click(screen.getByRole('button', { name: 'Make credit note' }))
  await waitFor(() => expect(screen.getByLabelText('Credit back on Tray')).toBeInvalid())
  expect(screen.getByLabelText('Credit back on Counter')).toBeValid()
})

it('receive payment: an amount typed before the invoices arrive is set against them, not kept as credit', async () => {
  let land: (v: unknown) => void = () => {}
  api.getAccount.mockReturnValue(new Promise((ok) => { land = ok }))
  const user = show(<ReceivePaymentDialog customerId={3} onClose={() => {}} />)
  await user.type(await screen.findByLabelText(/^Amount/), '150')
  land(account(1, 2))
  await waitFor(() => expect(screen.getByLabelText('Pay now on INV/1')).toHaveValue(100))
  expect(screen.getByLabelText('Pay now on INV/2')).toHaveValue(50)
})
