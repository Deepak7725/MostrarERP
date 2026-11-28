import { describe, expect, it } from 'vitest'
import { goodsReceiptSchema, linesFromOrder, rejected, toInput } from './goodsReceiptSchema'

const line = { materialId: '4', purchaseOrderLineId: '', open: '', receivedQuantity: '6', acceptedQuantity: '5', rate: '100', note: '' }
const header = { purchaseOrderId: '', supplierId: '1', grnDate: '2026-11-28', supplierInvoiceNo: '', supplierInvoiceDate: '', notes: '' }

describe('goods receipt form', () => {
  it('needs a supplier, a date and complete lines, and accepted cannot exceed received', () => {
    expect(goodsReceiptSchema.safeParse({ ...header, lines: [line] }).success).toBe(true)
    expect(goodsReceiptSchema.safeParse({ ...header, supplierId: '', lines: [line] }).success).toBe(false)
    expect(goodsReceiptSchema.safeParse({ ...header, lines: [] }).success).toBe(false)
    expect(goodsReceiptSchema.safeParse({ ...header, lines: [{ ...line, receivedQuantity: '0' }] }).success).toBe(false)
    expect(goodsReceiptSchema.safeParse({ ...header, lines: [{ ...line, acceptedQuantity: '7' }] }).success).toBe(false)
    expect(goodsReceiptSchema.safeParse({ ...header, lines: [{ ...line, acceptedQuantity: '0' }] }).success).toBe(true)
  })

  it('works out the rejected quantity and builds the API input', () => {
    expect(rejected(line)).toBe(1)
    expect(rejected({ receivedQuantity: '', acceptedQuantity: '1' })).toBeNull()
    const input = toInput({ ...header, supplierInvoiceNo: ' INV-7 ', lines: [{ ...line, purchaseOrderLineId: '9', note: ' cracked ' }] }, 2)
    expect(input.supplierInvoiceNo).toBe('INV-7')
    expect(input.lines[0]).toEqual({ materialId: 4, purchaseOrderLineId: 9, receivedQuantity: 6, acceptedQuantity: 5, rate: 100, note: 'cracked' })
    expect(input.version).toBe(2)
  })

  it('starts a receipt from the open balance of an order', () => {
    const lines = linesFromOrder({
      purchaseOrderId: 1, number: 'PO/0001', supplierId: 3, supplier: 'X',
      lines: [{ purchaseOrderLineId: 8, materialId: 4, materialCode: 'M', materialName: 'MDF', unit: 'Nos', ordered: 10, acceptedBefore: 5, balance: 5, rate: 100 }],
    })
    expect(lines[0]).toMatchObject({ purchaseOrderLineId: '8', open: '5', receivedQuantity: '5', acceptedQuantity: '5', rate: '100' })
  })
})
