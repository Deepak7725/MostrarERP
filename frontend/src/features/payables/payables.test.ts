import { describe, expect, it } from 'vitest'
import { previewLine, splitOldestFirst, type OpenBill } from './payablesApi'
import { billTotal, lineAmount, toInput, toValues } from './supplierBillSchema'

const bill = (id: number, balance: number): OpenBill => ({ id, billNo: `B${id}`, billDate: '2026-01-01', dueDate: '2026-02-01', grandTotal: balance, balance, daysOverdue: 0 })

describe('splitOldestFirst', () => {
  const bills = [bill(1, 1180), bill(2, 590), bill(3, 1000)]

  it('fills oldest due first and never above a balance', () => {
    expect(splitOldestFirst(1500, bills)).toEqual({ 1: 1180, 2: 320, 3: 0 })
  })

  it('puts the bill it was opened from first', () => {
    expect(splitOldestFirst(1500, bills, 3)).toEqual({ 3: 1000, 1: 500, 2: 0 })
  })

  it('leaves the rest unallocated when the amount is above everything owed', () => {
    const out = splitOldestFirst(5000, bills)
    expect(Object.values(out).reduce((a, b) => a + b, 0)).toBe(2770)
  })

  it('is paise safe', () => {
    expect(splitOldestFirst(0.3, [bill(1, 0.1), bill(2, 0.2)])).toEqual({ 1: 0.1, 2: 0.2 })
  })
})

describe('bill form helpers', () => {
  it('previews a line with GST', () => {
    expect(previewLine(10, 100, 18)).toEqual({ taxable: 1000, gst: 180, amount: 1180 })
  })

  it('shows no amount until the line is complete, and sums the complete ones', () => {
    expect(lineAmount({ quantity: '10', rate: '100', gstPercent: '' })).toBeNull()
    expect(billTotal([{ quantity: '10', rate: '100', gstPercent: '18' }, { quantity: '1', rate: '500', gstPercent: '18' }, { quantity: '', rate: '', gstPercent: '' }])).toBe(1770)
  })

  it('sends blank optional fields as null', () => {
    const v = { ...toValues(null, '2026-11-29'), supplierId: '4', billNo: ' SB-1 ', lines: [{ description: 'MDF', hsnCode: '', quantity: '2', rate: '10.5', gstPercent: '18' }] }
    expect(toInput(v, null)).toMatchObject({ supplierId: 4, billNo: 'SB-1', dueDate: null, goodsReceiptId: null, notes: null, lines: [{ hsnCode: null, quantity: 2, rate: 10.5, gstPercent: 18 }] })
  })
})
