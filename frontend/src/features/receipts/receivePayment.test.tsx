import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ToastProvider } from '../../shared/ui'
import { ReceivePaymentDialog } from '../collections/CollectionDialogs'
import { ReceiveDialog } from './ReceiptDialogs'
import { bankChoice, fullBalance, paiseText } from './receiptRules'
import type { ReceiptOptions } from './receiptsApi'

const api = vi.hoisted(() => ({ getReceiptOptions: vi.fn(), createReceipt: vi.fn(), getAccount: vi.fn(), receivePayment: vi.fn() }))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('./receiptsApi', async (real) => ({ ...(await real<typeof import('./receiptsApi')>()), getReceiptOptions: api.getReceiptOptions, createReceipt: api.createReceipt }))
vi.mock('../collections/collectionsApi', async (real) => ({
  ...(await real<typeof import('../collections/collectionsApi')>()), getAccount: api.getAccount, receivePayment: api.receivePayment,
}))

const options: ReceiptOptions = { modes: [{ id: 1, name: 'Cash' }, { id: 2, name: 'UPI' }], cashModeIds: [1], bankAccounts: [{ id: 7, name: 'HDFC' }] }
const inv = (id: number, balance: number) => ({ id, number: `INV/${id}`, invoiceDate: '2026-11-01', dueDate: '2026-12-01', grandTotal: balance, balance, daysOverdue: 0 })
const account = { customerId: 3, customerName: 'Ruby Jewels', owed: 454.35, overdue: 0, credit: 0, openInvoices: [inv(1, 100.35), inv(2, 354)] }

function show(dialog: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><ToastProvider>{dialog}</ToastProvider></QueryClientProvider>)
  return userEvent.setup()
}
const amount = () => screen.getByRole('spinbutton', { name: /^Amount/ })
const paidBy = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await screen.findByRole('option', { name })
  await user.selectOptions(screen.getByRole('combobox', { name: /^Paid by/ }), name)
}

beforeEach(() => {
  localStorage.clear()
  Object.values(api).forEach((f) => f.mockReset())
  api.getReceiptOptions.mockResolvedValue(options)
  api.getAccount.mockResolvedValue(account)
  api.createReceipt.mockResolvedValue({ number: 'RC/1' })
  api.receivePayment.mockResolvedValue({ number: 'RC/1', credit: 0 })
})

describe('receipt rules', () => {
  it('writes whole paise, without float tails', () => {
    expect(paiseText(1000.1 - 999.8)).toBe('0.3')
    expect(paiseText(354)).toBe('354')
    expect(paiseText(1180.35)).toBe('1180.35')
  })

  it('full balance: the invoice it was opened from, else the customer, never above what is owed', () => {
    expect(fullBalance(account, 2)).toBe(354)
    expect(fullBalance(account)).toBe(454.35)
    expect(fullBalance({ ...account, owed: 300 }, 2)).toBe(300)
    expect(fullBalance(account, 99)).toBe(0)
    expect(fullBalance(undefined)).toBe(0)
  })

  it('chooses the bank account only when there is just one', () => {
    expect(bankChoice(options, '')).toBe('7')
    const two = { ...options, bankAccounts: [...options.bankAccounts, { id: 8, name: 'SBI' }] }
    expect(bankChoice(two, '')).toBe('')
    expect(bankChoice(two, '8')).toBe('8')
    expect(bankChoice(undefined, '')).toBe('')
  })
})

describe('Receive payment on an order', () => {
  it('starts with the advance still due and the last mode used here; else the balance (task G.1)', async () => {
    const user = show(<ReceiveDialog orderId={5} orderNumber="SO/5" maxAmount={1000} advanceDue={400} onClose={() => {}} />)
    expect(amount()).toHaveValue(400)
    await paidBy(user, 'UPI')
    await user.click(screen.getByRole('button', { name: 'Save receipt' }))
    await waitFor(() => expect(localStorage.getItem('mostrar.paymentMode')).toBe('2'))
    cleanup()
    show(<ReceiveDialog orderId={5} orderNumber="SO/5" maxAmount={600} onClose={() => {}} />)
    expect(amount()).toHaveValue(600)
    await waitFor(() => expect(screen.getByRole('combobox', { name: /^Paid by/ })).toHaveDisplayValue('UPI'))
    expect(screen.getByRole('combobox', { name: /^Bank account/ })).toHaveDisplayValue('HDFC')
    cleanup()
    api.getReceiptOptions.mockResolvedValue({ ...options, modes: [options.modes[0]] }) // that mode was removed from the list
    show(<ReceiveDialog orderId={5} orderNumber="SO/5" maxAmount={600} onClose={() => {}} />)
    await screen.findByRole('option', { name: 'Cash' })
    expect(screen.getByRole('combobox', { name: /^Paid by/ })).toHaveDisplayValue('Choose…')
  })

  it('fills the balance with one tap and has the only bank chosen', async () => {
    const user = show(<ReceiveDialog orderId={5} orderNumber="SO/5" maxAmount={1000.1 - 645.8} onClose={() => {}} />)
    await user.clear(amount())
    await user.click(screen.getByRole('button', { name: 'Save receipt' }))
    expect(screen.getByText('Enter the amount.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Full balance ₹354.30' }))
    expect(amount()).toHaveValue(354.3)
    expect(screen.queryByText('Enter the amount.')).toBeNull()
    expect(api.createReceipt).not.toHaveBeenCalled()
    await paidBy(user, 'UPI')
    expect(screen.getByRole('combobox', { name: /^Bank account/ })).toHaveDisplayValue('HDFC')
    await user.click(screen.getByRole('button', { name: 'Save receipt' }))
    await waitFor(() => expect(api.createReceipt).toHaveBeenCalledWith(expect.objectContaining({ amount: 354.3, bankAccountId: 7 }), expect.anything()))
  })

  it('sends no bank for cash, also after a bank was shown', async () => {
    const user = show(<ReceiveDialog orderId={5} orderNumber="SO/5" maxAmount={100} onClose={() => {}} />)
    await user.clear(amount())
    await user.type(amount(), '50')
    await paidBy(user, 'UPI')
    await user.selectOptions(screen.getByRole('combobox', { name: /^Bank account/ }), 'HDFC')
    await paidBy(user, 'Cash')
    await user.click(screen.getByRole('button', { name: 'Save receipt' }))
    await waitFor(() => expect(api.createReceipt).toHaveBeenCalledWith(expect.objectContaining({ amount: 50, bankAccountId: null }), expect.anything()))
  })

  it('shows no button when nothing is owed', () => {
    show(<ReceiveDialog orderId={5} orderNumber="SO/5" maxAmount={0} onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: /Full balance/ })).toBeNull()
  })
})

describe('Receive payment from a customer', () => {
  it('opened from an invoice: fills that invoice only', async () => {
    const user = show(<ReceivePaymentDialog customerId={3} invoiceId={2} onClose={() => {}} />)
    await user.click(await screen.findByRole('button', { name: 'Full balance ₹354.00' }))
    expect(screen.getByRole('spinbutton', { name: 'Pay now on INV/2' })).toHaveValue(354)
    expect(screen.getByRole('spinbutton', { name: 'Pay now on INV/1' })).toHaveValue(null)
  })

  it('opened from the customer: fills all of it, split over the invoices, and saves', async () => {
    const user = show(<ReceivePaymentDialog customerId={3} onClose={() => {}} />)
    await user.click(await screen.findByRole('button', { name: 'Full balance ₹454.35' }))
    await paidBy(user, 'Cash')
    await user.click(screen.getByRole('button', { name: 'Save receipt' }))
    await waitFor(() => expect(api.receivePayment).toHaveBeenCalledWith(expect.objectContaining({
      amount: 454.35, bankAccountId: null, allocations: [{ invoiceId: 1, amount: 100.35 }, { invoiceId: 2, amount: 354 }],
    }), expect.anything()))
  })
})
