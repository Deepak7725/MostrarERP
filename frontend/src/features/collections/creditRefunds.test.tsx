import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { AccountCard } from './AccountCard'

// Task H.3: customer credit paid back.
const api = vi.hoisted(() => ({ getAccount: vi.fn(), getCreditRefunds: vi.fn(), payBackCredit: vi.fn(), cancelCreditRefund: vi.fn() }))
const refused = vi.hoisted(() => new Set<string>())
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: (_: string, action = 'view') => !refused.has(action) }))
vi.mock('../receipts/receiptsApi', async (real) => ({
  ...(await real<typeof import('../receipts/receiptsApi')>()),
  getReceiptOptions: async () => ({ modes: [{ id: 1, name: 'Cash' }, { id: 2, name: 'UPI' }], cashModeIds: [1], bankAccounts: [{ id: 5, name: 'SBI 1234' }] }),
}))
vi.mock('./collectionsApi', async (real) => ({ ...(await real<typeof import('./collectionsApi')>()), ...api }))

const refund = { id: 9, customerId: 3, refundDate: '2026-12-20', mode: 'UPI', reference: 'U1', bankAccount: null, amount: 200, sources: 'REC/0001, CN/0002', status: 'Paid', cancelReason: null, paidBy: 'Meena', canCancel: true, version: 4 }

function show(credit = 500.5) {
  api.getAccount.mockResolvedValue({ customerId: 3, customerName: 'Ruby', owed: 0, overdue: 0, credit, openInvoices: [] })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const refreshed = vi.spyOn(client, 'invalidateQueries')
  render(<QueryClientProvider client={client}><ToastProvider><MemoryRouter><AccountCard customerId={3} /></MemoryRouter></ToastProvider></QueryClientProvider>)
  return { user: userEvent.setup(), keys: () => refreshed.mock.calls.map(([f]) => String(f?.queryKey?.[0])) }
}

beforeEach(() => {
  localStorage.clear()
  refused.clear()
  for (const call of Object.values(api)) call.mockReset()
  api.getCreditRefunds.mockResolvedValue([])
  api.payBackCredit.mockResolvedValue(refund)
})

describe('pay back credit', () => {
  it('starts with all the free credit; a lost answer is asked again with the same key, then everything is read again', async () => {
    const { user, keys } = show()
    api.payBackCredit.mockRejectedValueOnce(new ApiError(0, {}))
    await user.click(await screen.findByRole('button', { name: 'Pay back credit' }))
    expect(screen.getByRole('spinbutton', { name: /^Amount/ })).toHaveValue(500.5)
    await screen.findByRole('option', { name: 'UPI' })
    await user.selectOptions(screen.getByRole('combobox', { name: /^Paid back by/ }), 'UPI')
    await user.click(screen.getByRole('button', { name: 'Save pay-back' }))
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const [first, second] = api.payBackCredit.mock.calls.map(([input]) => input)
    expect(first).toMatchObject({ customerId: 3, amount: 500.5, paymentModeId: 2, bankAccountId: 5, reference: null, clientKey: expect.any(String) })
    expect(second).toEqual(first)
    expect(keys()).toEqual(expect.arrayContaining(['outstanding', 'credit-refunds', 'receipts', 'credit-notes', 'orders', 'invoices', 'dashboard']))
  })

  it('a refusal keeps what was typed', async () => {
    const { user } = show()
    api.payBackCredit.mockRejectedValue(new ApiError(400, { errors: { amount: ['Only ₹100.00 is free.'] } }))
    await user.click(await screen.findByRole('button', { name: 'Pay back credit' }))
    await screen.findByRole('option', { name: 'Cash' })
    await user.selectOptions(screen.getByRole('combobox', { name: /^Paid back by/ }), 'Cash')
    await user.type(screen.getByRole('textbox', { name: 'Reference' }), 'By hand')
    await user.click(screen.getByRole('button', { name: 'Save pay-back' }))
    await waitFor(() => expect(screen.getByRole('spinbutton', { name: /^Amount/ })).toHaveAccessibleDescription('Only ₹100.00 is free.'))
    expect(screen.getByRole('textbox', { name: 'Reference' })).toHaveValue('By hand')
  })

  it('is not offered without credit, nor without the right to record money', async () => {
    show(0)
    expect(await screen.findByText('₹0.00')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pay back credit' })).toBeNull()
  })

  it('without the rights there is no button and no list is asked for', async () => {
    refused.add('create').add('view')
    show()
    expect(await screen.findByText('₹500.50')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pay back credit' })).toBeNull()
    expect(api.getCreditRefunds).not.toHaveBeenCalled()
  })

  it('a wrong entry is cancelled with a reason, only where the server allows it', async () => {
    api.getCreditRefunds.mockResolvedValue([refund, { ...refund, id: 8, amount: 50, status: 'Cancelled', cancelReason: 'Typed twice', canCancel: false }])
    api.cancelCreditRefund.mockResolvedValue({ ...refund, status: 'Cancelled' })
    const { user } = show()
    expect(await screen.findByText('Typed twice')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Cancel entry/ }))
    await user.type(await screen.findByRole('textbox', { name: /^Why/ }), 'Wrong customer')
    await user.click(screen.getByRole('button', { name: 'Cancel entry' }))
    await waitFor(() => expect(api.cancelCreditRefund).toHaveBeenCalledWith(9, 'Wrong customer', 4))
  })
})
