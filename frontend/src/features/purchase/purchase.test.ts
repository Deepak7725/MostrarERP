import { describe, expect, it } from 'vitest'
import { purchaseOrderSchema, toInput, toPreview } from './purchaseOrderSchema'
import { supplierSchema, toInput as supplierInput, toValues } from './supplierSchema'

const line = { materialId: '4', quantity: '10', rate: '100.50', taxRateId: '2' }

describe('purchase order form', () => {
  it('needs a supplier and at least one complete line', () => {
    expect(purchaseOrderSchema.safeParse({ supplierId: '', expectedDate: '', terms: '', notes: '', lines: [line] }).success).toBe(false)
    expect(purchaseOrderSchema.safeParse({ supplierId: '1', expectedDate: '', terms: '', notes: '', lines: [] }).success).toBe(false)
    expect(purchaseOrderSchema.safeParse({ supplierId: '1', expectedDate: '', terms: '', notes: '', lines: [{ ...line, quantity: '0' }] }).success).toBe(false)
    expect(purchaseOrderSchema.safeParse({ supplierId: '1', expectedDate: '', terms: '', notes: '', lines: [line] }).success).toBe(true)
  })

  it('turns the form into the API input and a live-totals request only when every line is complete', () => {
    const values = { supplierId: '1', expectedDate: '', terms: ' Pay in 30 days ', notes: '', lines: [line] }
    expect(toInput(values, 3)).toEqual({
      supplierId: 1,
      expectedDate: null,
      terms: 'Pay in 30 days',
      notes: null,
      lines: [{ materialId: 4, quantity: 10, rate: 100.5, taxRateId: 2 }],
      version: 3,
    })
    expect(toPreview(values)?.lines).toHaveLength(1)
    expect(toPreview({ supplierId: '1', lines: [{ ...line, rate: '' }] })).toBeNull()
    expect(toPreview({ supplierId: '', lines: [line] })).toBeNull()
  })
})

describe('supplier form', () => {
  it('checks the GSTIN against the state and sends blanks as null', () => {
    const base = toValues(null)
    expect(supplierSchema.safeParse({ ...base, name: 'Sri Board Traders', stateCode: '33' }).success).toBe(true)
    expect(supplierSchema.safeParse({ ...base, name: 'X', stateCode: '33', gstin: '27AAPFU0939F1ZV' }).success).toBe(false)
    expect(supplierInput({ ...base, name: ' Sri Board ', stateCode: '33' }, null)).toMatchObject({ name: 'Sri Board', gstin: null, mobile: null, paymentTermsDays: null })
  })
})
