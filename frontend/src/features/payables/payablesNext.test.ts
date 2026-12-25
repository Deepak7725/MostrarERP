import { expect, it } from 'vitest'
import type { SupplierBillStatus, SupplierPaymentStatus } from './payablesApi'
import { supplierBillNext, supplierPaymentNext } from './payablesNext'

const BILL: Record<SupplierBillStatus, 'next' | 'done' | 'stopped'> = { Open: 'next', PartPaid: 'next', Paid: 'done', Cancelled: 'stopped' }
const PAYMENT: Record<SupplierPaymentStatus, 'done' | 'stopped'> = { Paid: 'done', Cancelled: 'stopped' }

it('a supplier bill and payment have a line in every status (task G.6)', () => {
  for (const [status, kind] of Object.entries(BILL) as [SupplierBillStatus, (typeof BILL)[SupplierBillStatus]][]) {
    const bill = { status, balance: 270, dueDate: '2027-01-20' }
    const mine = supplierBillNext({ ...bill, canPay: kind === 'next' }, 'Accounts')
    expect([mine.state.kind, mine.main]).toEqual([kind, kind === 'next' ? 'pay' : null])
    expect(mine.state.text).not.toBe('')
    expect(supplierBillNext({ ...bill, canPay: false }, 'Accounts').state.kind).toBe(kind === 'next' ? 'waiting' : kind)
  }
  expect(supplierBillNext({ status: 'Open', balance: 270, dueDate: '2027-01-20', canPay: true }, '').state.text).toContain('₹270.00')
  for (const [status, kind] of Object.entries(PAYMENT) as [SupplierPaymentStatus, 'done' | 'stopped'][]) expect(supplierPaymentNext({ status, amount: 5, supplier: 'Sri' })).toMatchObject({ kind, text: expect.stringMatching(/./) })
})
