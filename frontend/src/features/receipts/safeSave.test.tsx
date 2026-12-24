import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { CreditNoteDialog, ReceivePaymentDialog } from '../collections/CollectionDialogs'
import type { Invoice } from '../invoices/invoicesApi'
import { ExpenseFormPage } from '../payables/ExpenseFormPage'
import { PaySupplierDialog } from '../payables/PayablesDialogs'
import { ReceiveDialog } from './ReceiptDialogs'

// Task F.45: a lost answer never makes a second receipt, supplier payment, expense or credit note.
const api = vi.hoisted(() => ({ createReceipt: vi.fn(), receivePayment: vi.fn(), createCreditNote: vi.fn(), paySupplier: vi.fn(), createExpense: vi.fn(), updateExpense: vi.fn(), getExpense: vi.fn(), getExpenseOptions: vi.fn(), getAccount: vi.fn() }))
const me = vi.hoisted(() => ({ id: 2 }))
const options = { modes: [{ id: 1, name: 'Cash' }], cashModeIds: [1], bankAccounts: [] }
vi.mock('../auth/useSession', () => ({ useSession: () => me }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: () => true }))
vi.mock('./receiptsApi', async (real) => ({ ...(await real<typeof import('./receiptsApi')>()), getReceiptOptions: async () => options, createReceipt: api.createReceipt }))
vi.mock('../collections/collectionsApi', async (real) => ({
  ...(await real<typeof import('../collections/collectionsApi')>()), getAccount: api.getAccount, receivePayment: api.receivePayment, createCreditNote: api.createCreditNote,
  getCreditable: async () => [{ invoiceLineId: 9, description: 'Counter set', unit: 'Nos', quantity: 4, left: 4, rate: 100, discountPercent: 0, gstPercent: 18 }],
}))
vi.mock('../payables/payablesApi', async (real) => ({
  ...(await real<typeof import('../payables/payablesApi')>()), paySupplier: api.paySupplier, createExpense: api.createExpense, updateExpense: api.updateExpense, getExpense: api.getExpense, getExpenseOptions: api.getExpenseOptions, getPaymentOptions: async () => options,
  getSupplierAccount: async () => ({ supplierId: 4, supplier: 'Sri Board', owed: 500, overdue: 0, openBills: [{ id: 8, billNo: 'SB-1', billDate: '2026-12-01', dueDate: '2026-12-31', grandTotal: 500, balance: 500, daysOverdue: 0 }] }),
}))

const account = (owed: number) => ({
  customerId: 3, customerName: 'Ruby Jewels', owed, overdue: 0, credit: 0,
  openInvoices: owed > 0 ? [{ id: 1, number: 'INV/1', invoiceDate: '2026-11-01', dueDate: '2026-12-01', grandTotal: owed, balance: owed, daysOverdue: 0 }] : [],
})
const lost = () => new ApiError(0, { detail: 'The server could not be reached.' })
const saved = { id: 12, number: 'RC/12', credit: 0, applied: 1, totals: { grandTotal: 1 } }

function show(element: ReactNode, at = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '/', element }, { path: '/:id/edit', element }, { path: '*', element: <p>Elsewhere</p> }], { initialEntries: [at] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return userEvent.setup()
}
type User = ReturnType<typeof userEvent.setup>
const press = async (user: User, name: string | RegExp) => user.click(await screen.findByRole('button', { name }))
const amount = () => screen.findByLabelText(/^Amount/)
const box = () => screen.findByRole('dialog', { name: 'No answer from the server' })
const noBox = () => expect(screen.queryByRole('dialog', { name: 'No answer from the server' })).toBeNull()
const cash = async (user: User) => {
  await screen.findByRole('option', { name: 'Cash' })
  await user.selectOptions(screen.getByRole('combobox', { name: /^Paid by/ }), 'Cash')
}
const fill = async (user: User, value: string) => {
  await user.clear(await amount())
  await user.type(await amount(), value)
  await cash(user)
}
const order = (onClose = () => {}, id = 5) => <ReceiveDialog orderId={id} orderNumber={`SO/${id}`} maxAmount={1000} onClose={onClose} />
const sent = (f: ReturnType<typeof vi.fn>, call: number) => f.mock.calls[call]?.[0] as { clientKey: string; amount: number }

beforeEach(() => {
  localStorage.clear()
  me.id = 2
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue(saved))
  api.getAccount.mockResolvedValue(account(500))
  api.getExpenseOptions.mockResolvedValue({ heads: [{ id: 6, name: 'Electricity' }], modes: options.modes })
})

describe('no answer to a money save', () => {
  const forms: [string, keyof typeof api, () => ReactNode, (user: User) => Promise<void>][] = [
    ['receipt on an order', 'createReceipt', () => order(), async (user) => { await fill(user, '500'); await press(user, 'Save receipt') }],
    ['payment from a customer', 'receivePayment', () => <ReceivePaymentDialog customerId={3} onClose={() => {}} />, async (user) => {
      await screen.findByText('INV/1')
      await fill(user, '500')
      await press(user, 'Save receipt')
    }],
    ['payment to a supplier', 'paySupplier', () => <PaySupplierDialog supplierId={4} onClose={() => {}} />, async (user) => {
      await screen.findByText('SB-1')
      await fill(user, '500')
      await press(user, 'Save payment')
    }],
    ['expense', 'createExpense', () => <ExpenseFormPage />, async (user) => {
      await fill(user, '500')
      await user.selectOptions(screen.getByRole('combobox', { name: /^Head/ }), 'Electricity')
      await press(user, 'Save expense')
    }],
    ['credit note', 'createCreditNote', () => <CreditNoteDialog inv={{ id: 1, number: 'INV/1' } as Invoice} onClose={() => {}} onDone={() => {}} />, async (user) => {
      await user.type(await screen.findByRole('textbox', { name: /Counter set/ }), '1')
      await user.type(screen.getByRole('textbox', { name: /^Reason/ }), 'Returned')
      await press(user, /^(Make|Save) credit note/)
    }],
  ]

  it.each(forms)('%s: Try again sends the very same request, also after closing and opening the form', async (_, call, form, save) => {
    api[call].mockRejectedValue(lost())
    let user = show(form())
    await save(user)
    expect(await box()).toHaveTextContent('may already be saved')
    await press(user, 'Try again')
    await screen.findByText(/Still no answer/)
    cleanup()

    api[call].mockResolvedValue(saved)
    user = show(form())
    await box()
    await press(user, 'Try again')
    await screen.findByText('Recorded once.')
    expect(api[call]).toHaveBeenCalledTimes(3)
    expect(sent(api[call], 0).clientKey).toMatch(/^[0-9a-f-]{36}$/)
    expect(sent(api[call], 1)).toEqual(sent(api[call], 0))
    expect(sent(api[call], 2)).toEqual(sent(api[call], 0))
    cleanup()

    show(form())
    await screen.findByRole('button', { name: /^(Make|Save)/ })
    noBox()
  })

  it.each([['502', new ApiError(502, {})], ['504', new ApiError(504, {})], ['500', new ApiError(500, {})], ['an answer cut off half way', new SyntaxError('Unexpected end of JSON input')]])('%s counts as no answer', async (_, err) => {
    api.createReceipt.mockRejectedValue(err)
    const user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    await box()
  })

  it('closed while still saving: opening the form again asks first', async () => {
    api.createReceipt.mockReturnValue(new Promise(() => {}))
    const user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    cleanup()
    show(order())
    expect(await box()).toHaveTextContent('₹500.00')
  })

  it('the kept payment wins over the filled-in advance and mode (task G.1)', async () => {
    localStorage.setItem('mostrar.paymentMode', '2')
    api.createReceipt.mockReturnValue(new Promise(() => {}))
    let user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    cleanup()
    user = show(<ReceiveDialog orderId={5} orderNumber="SO/5" maxAmount={1000} advanceDue={300} onClose={() => {}} />)
    await box()
    await press(user, /^Change/)
    expect(await amount()).toHaveValue(500)
    expect(screen.getByRole('combobox', { name: /^Paid by/ })).toHaveDisplayValue('Cash')
  })

  it('works when the balance already shows the payment', async () => {
    api.receivePayment.mockRejectedValueOnce(lost())
    const user = show(<ReceivePaymentDialog customerId={3} onClose={() => {}} />)
    await screen.findByText('INV/1')
    await fill(user, '500')
    await press(user, 'Save receipt')
    await box()
    cleanup()
    api.getAccount.mockResolvedValue(account(0))
    const again = show(<ReceivePaymentDialog customerId={3} onClose={() => {}} />)
    await press(again, 'Try again')
    await screen.findByText('Recorded once.')
    expect(sent(api.receivePayment, 1)).toEqual(sent(api.receivePayment, 0))
  })

  it('changed details keep the key; when the first was saved the message says so and the next save is a new one', async () => {
    api.createReceipt.mockRejectedValueOnce(lost())
    api.createReceipt.mockRejectedValueOnce(new ApiError(400, { errors: { amount: ['Too much.'] } }))
    api.createReceipt.mockRejectedValueOnce(new ApiError(422, { detail: 'Already saved as receipt RC/12: ₹500.00.' }))
    const user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    await box()
    await press(user, 'Change details')
    expect(await amount()).toHaveValue(500)
    await fill(user, '600')
    await press(user, 'Save receipt')
    await screen.findAllByText('Too much.')
    await press(user, 'Save receipt')
    await screen.findByText(/Already saved as receipt RC\/12/)
    await press(user, 'Save receipt')
    await screen.findByText('Receipt RC/12 saved')
    const keys = [0, 1, 2, 3].map((i) => sent(api.createReceipt, i).clientKey)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).toBe(keys[0])
    expect(keys[3]).not.toBe(keys[0])
    expect(Object.keys(localStorage)).toEqual(['mostrar.paymentMode']) // nothing unanswered is kept
  })

  it('opened again, Change details still has what was typed', async () => {
    api.receivePayment.mockRejectedValue(lost())
    const user = show(<ReceivePaymentDialog customerId={3} onClose={() => {}} />)
    await screen.findByText('INV/1')
    await fill(user, '450')
    await press(user, 'Save receipt')
    await box()
    cleanup()
    const again = show(<ReceivePaymentDialog customerId={3} onClose={() => {}} />)
    await press(again, 'Change details')
    expect(await amount()).toHaveValue(450)
    expect(await screen.findByRole('spinbutton', { name: 'Pay now on INV/1' })).toHaveValue(450)
    expect(screen.getByRole('combobox', { name: /^Paid by/ })).toHaveDisplayValue('Cash')
  })

  it('the box stays when the rest of the page cannot be fetched either', async () => {
    api.createExpense.mockRejectedValue(lost())
    const user = show(<ExpenseFormPage />)
    await fill(user, '500')
    await user.selectOptions(screen.getByRole('combobox', { name: /^Head/ }), 'Electricity')
    api.getExpenseOptions.mockRejectedValue(lost())
    await press(user, 'Save expense')
    await box()
    await act(() => new Promise((r) => setTimeout(r, 50)))
    await box()
  })

  it('after "already saved" the balance is fetched again', async () => {
    api.receivePayment.mockRejectedValueOnce(new ApiError(422, { detail: 'Already saved as receipt RC/12.' }))
    const user = show(<ReceivePaymentDialog customerId={3} onClose={() => {}} />)
    await screen.findByText('INV/1')
    await fill(user, '500')
    await press(user, 'Save receipt')
    await screen.findByText(/Already saved/)
    await waitFor(() => expect(api.getAccount).toHaveBeenCalledTimes(2))
  })

  it('a save that never ends is given up, and then asks', async () => {
    const stop = new AbortController()
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(stop.signal)
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation((_, init) => new Promise((_ok, fail) => init?.signal?.addEventListener('abort', () => fail(new DOMException('', 'TimeoutError')))))
    const real = await vi.importActual<typeof import('./receiptsApi')>('./receiptsApi')
    api.createReceipt.mockImplementation(real.createReceipt)
    const user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    noBox()
    act(() => stop.abort())
    await box()
    expect(timeout).toHaveBeenCalledWith(30_000)
    timeout.mockRestore()
    fetched.mockRestore()
  })

  it('another tab has an unanswered save: that one is asked about first, not written over', async () => {
    const user = show(order())
    await fill(user, '500')
    const other = { clientKey: 'other-tab', orderId: 5, receiptDate: '2026-12-23', paymentModeId: 1, reference: null, bankAccountId: null, amount: 300 }
    localStorage.setItem('mostrar.unanswered.2.order-5', JSON.stringify(other))
    await press(user, 'Save receipt')
    expect(await box()).toHaveTextContent('₹300.00')
    expect(api.createReceipt).not.toHaveBeenCalled()
    await press(user, 'Try again')
    await screen.findByText('Recorded once.')
    expect(sent(api.createReceipt, 0)).toEqual(other)
  })

  it('the same save refused for its amount was never recorded: it stops asking', async () => {
    api.createReceipt.mockRejectedValueOnce(lost())
    api.createReceipt.mockRejectedValueOnce(new ApiError(400, { errors: { amount: ['Nothing is owed.'] } }))
    const user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    await press(user, 'Try again')
    await screen.findAllByText('Nothing is owed.')
    expect(localStorage).toHaveLength(0)
  })

  it('"not found" can come after a real save (no right to see it): the key is kept', async () => {
    api.createReceipt.mockRejectedValue(new ApiError(404, { detail: 'That receipt was not found.' }))
    const user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    await press(user, 'Try again')
    await screen.findByText(/Still no answer/)
    expect(sent(api.createReceipt, 1)).toEqual(sent(api.createReceipt, 0))
  })

  it('editing an expense is not mixed up with a new one that got no answer', async () => {
    const waiting = JSON.stringify({ clientKey: 'x', expenseDate: '2026-12-23', expenseHeadId: 6, amount: 500, gstAmount: null, paymentModeId: null, paidTo: null, note: null, version: null })
    localStorage.setItem('mostrar.unanswered.2.expense', waiting)
    api.getExpense.mockResolvedValue({ id: 7, expenseDate: '2026-12-20', expenseHeadId: 6, head: 'Electricity', amount: 80, gstAmount: null, paymentModeId: null, paidTo: null, note: null, version: 3 })
    const user = show(<ExpenseFormPage />, '/7/edit')
    expect(await amount()).toHaveValue('80')
    noBox()
    await user.clear(await amount())
    await user.type(await amount(), '90')
    await press(user, 'Save')
    await waitFor(() => expect(api.updateExpense).toHaveBeenCalledWith(7, expect.objectContaining({ amount: 90, version: 3 })))
    expect(api.createExpense).not.toHaveBeenCalled()
    expect(localStorage.getItem('mostrar.unanswered.2.expense')).toBe(waiting)
  })

  it.each([401, 403, 429])('a retry refused with %i keeps the box: it says nothing about the first try', async (status) => {
    api.createReceipt.mockRejectedValueOnce(lost())
    api.createReceipt.mockRejectedValueOnce(new ApiError(status, { detail: 'Not now.' }))
    const user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    await press(user, 'Try again')
    await screen.findByText(/Not now\./)
    await press(user, 'Try again')
    await screen.findByText('Recorded once.')
    expect(sent(api.createReceipt, 2)).toEqual(sent(api.createReceipt, 0))
  })

  it('a first save the server refused leaves nothing behind', async () => {
    api.createReceipt.mockRejectedValue(new ApiError(400, { errors: { amount: ['Too much.'] } }))
    const user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    await screen.findAllByText('Too much.')
    expect(localStorage).toHaveLength(0)
  })

  it('two equal payments one after the other are two payments', async () => {
    for (let i = 0; i < 2; i++) {
      const user = show(order())
      await fill(user, '500')
      await press(user, 'Save receipt')
      await screen.findByText('Receipt RC/12 saved')
      cleanup()
    }
    expect(sent(api.createReceipt, 1).clientKey).not.toBe(sent(api.createReceipt, 0).clientKey)
  })

  it('belongs to one person and one order', async () => {
    api.createReceipt.mockRejectedValue(lost())
    const user = show(order())
    await fill(user, '500')
    await press(user, 'Save receipt')
    await box()
    cleanup()
    show(order(() => {}, 6))
    await amount()
    noBox()
    cleanup()
    me.id = 3
    show(order())
    await amount()
    noBox()
  })
})
