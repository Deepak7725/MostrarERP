import { describe, expect, it } from 'vitest'
import { splitOldestFirst, type OpenInvoice } from './collectionsApi'

const inv = (id: number, balance: number): OpenInvoice => ({ id, number: `INV/${id}`, invoiceDate: '2026-11-01', dueDate: '2026-12-01', grandTotal: balance, balance, daysOverdue: 0 })

describe('splitOldestFirst', () => {
  it('fills the oldest invoices first and never above a balance', () => {
    expect(splitOldestFirst(50000, [inv(1, 40000), inv(2, 48380)])).toEqual({ 1: 40000, 2: 10000 })
  })

  it('starts with the invoice the payment was opened from', () => {
    expect(splitOldestFirst(50000, [inv(1, 40000), inv(2, 48380)], 2)).toEqual({ 2: 48380, 1: 1620 })
  })

  it('leaves the rest unset when the amount is more than owed (it becomes credit)', () => {
    expect(splitOldestFirst(100.55, [inv(1, 0.25), inv(2, 50.1)])).toEqual({ 1: 0.25, 2: 50.1 })
  })
})
