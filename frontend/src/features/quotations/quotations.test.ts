import { describe, expect, it } from 'vitest'
import { addDays, formField, newCharge, newTypedLine, quotationSchema, toInput, toPreview, toValues, type LineValues } from './quotationSchema'
import { docNo, emailLink, looksLikeEmail, statusName, whatsAppLink, type Quotation } from './quotationsApi'

const productLine: LineValues = {
  ...newTypedLine(),
  variantId: 7, productId: 3, label: 'BUST-1 · H 30 cm', description: 'Neck bust, H 30 cm', finishId: '5', quantity: '4', unitId: '1',
  rate: '3200', discount: '6', taxRateId: '2', hsnCodeId: '9',
}
const typedLine: LineValues = { ...newTypedLine(), description: 'Counter set', unitId: '1', rate: '86000', taxRateId: '2', hsnCodeId: '' }
const values = (lines: LineValues[]) => ({
  showroomId: '', validTill: '2026-12-10', placeOfSupply: '33', assignedToId: '', terms: '', notes: '', lines, charges: [],
})

describe('quotation editor rules', () => {
  it('sends only the discount and choices for a product line; the catalogue gives the rest', () => {
    const input = toInput(values([productLine, typedLine]), { customerId: null, leadId: 4 }, null)
    expect(input.lines[0]).toEqual({
      productVariantId: 7, description: 'Neck bust, H 30 cm', finishId: 5, colourId: null, quantity: 4, unitId: null, rate: null,
      discountPercent: 6, taxRateId: null, hsnCodeId: null, fromDesign: false,
    })
    expect(input.lines[1]).toMatchObject({ productVariantId: null, unitId: 1, rate: 86000, discountPercent: 0, taxRateId: 2, hsnCodeId: null })
    expect(input.leadId).toBe(4)
    expect(input.terms).toBeNull()
  })

  it('keeps the design flag of lines counted from the shop design (task D.7) through an edit', () => {
    const input = toInput(values([{ ...productLine, fromDesign: true }, { ...typedLine, fromDesign: true }, typedLine]), { customerId: null, leadId: 4 }, 3)
    expect(input.lines.map((l) => l.fromDesign)).toEqual([true, true, false])
    expect(quotationSchema.safeParse(values([{ ...productLine, fromDesign: true }])).success).toBe(true)
  })

  it('asks a typed line for its description, unit, rate and GST', () => {
    const result = quotationSchema.safeParse(values([newTypedLine()]))
    expect(result.success).toBe(false)
    const paths = result.error!.issues.map((i) => i.path.join('.'))
    expect(paths).toEqual(expect.arrayContaining(['lines.0.description', 'lines.0.unitId', 'lines.0.rate', 'lines.0.taxRateId']))
    expect(quotationSchema.safeParse(values([])).success).toBe(false)
    expect(quotationSchema.safeParse(values([productLine])).success).toBe(true)
    expect(quotationSchema.safeParse(values([{ ...productLine, discount: '101' }])).success).toBe(false)
    expect(quotationSchema.safeParse(values([{ ...productLine, quantity: '0' }])).success).toBe(false)
  })

  it('asks for live totals only when every row is complete', () => {
    expect(toPreview(values([productLine]))).not.toBeNull()
    expect(toPreview(values([productLine, newTypedLine()]))).toBeNull()
    expect(toPreview({ ...values([productLine]), charges: [newCharge()] })).toBeNull()
    expect(toPreview({ ...values([productLine]), placeOfSupply: '' })).toBeNull()
  })

  it('maps server field names, adds days and names versions', () => {
    expect(formField('lines[2].rate')).toBe('lines.2.rate')
    expect(addDays('2026-11-25', 15)).toBe('2026-12-10')
    expect(addDays('2026-12-25', 15)).toBe('2027-01-09')
    expect(docNo({ number: 'QT/0001', versionNumber: 2 })).toBe('QT/0001 · v2')
    expect(statusName(undefined, 'PendingApproval')).toBe('Pending approval')
  })

  it('loads a saved quotation into the editor, finding a typed line HSN code by its code', () => {
    const line = {
      isCharge: false, productVariantId: null, productId: null, productCode: null, variantLabel: null, photoId: null, description: 'Installation',
      finishId: null, finish: null, colourId: null, colour: null, unitId: 1, unit: 'Job', hsnCode: '9987', quantity: 1, rate: 4000, discountPercent: 0,
      taxRateId: 2, gstPercent: 18, gross: 4000, discount: 0, taxable: 4000, cgst: 0, sgst: 0, igst: 720, amount: 4720,
    }
    const q = { showroomId: 8, validTill: '2026-12-02', placeOfSupply: '32', assignedToId: 3, terms: null, notes: 'x', lines: [line], charges: [{ ...line, isCharge: true, description: 'Transport', rate: 1500 }] } as unknown as Quotation
    const v = toValues(q, { validTill: '', placeOfSupply: '', terms: null, assignedToId: null }, [{ id: 21, code: '9987', description: 'Installation', defaultTaxRateId: null, isActive: true }])
    expect(v.lines[0]).toMatchObject({ hsnCodeId: '21', rate: '4000', discount: '', unitId: '1' })
    expect(v.charges).toEqual([{ name: 'Transport', amount: '1500', taxRateId: '2', hsnCodeId: '21' }])
    expect(v.showroomId).toBe('8')
  })
})

describe('typed line size, finish and colour (task E.11)', () => {
  const base = { ...typedLine, lengthMm: '2000', widthMm: '500', heightMm: '', finishId: '11', colourId: '12' }

  it('sends the size in mm with the finish and colour', () => {
    const line = toInput(quotationSchema.parse(values([base])), { customerId: 1, leadId: null }, null).lines[0]
    expect([line.lengthMm, line.widthMm, line.heightMm, line.finishId, line.colourId]).toEqual([2000, 500, null, 11, 12])
  })

  it('refuses a size of 0 or above 100,000 mm', () => {
    expect(quotationSchema.safeParse(values([{ ...base, widthMm: '0' }])).success).toBe(false)
    expect(quotationSchema.safeParse(values([{ ...base, heightMm: '100001' }])).success).toBe(false)
  })
})

describe('send links (task 1.9)', () => {
  it('adds 91 (India) to a 10-digit mobile and keeps a number with its country code', () => {
    expect(whatsAppLink('98470 12345', 'Hi & bye')).toBe('https://wa.me/919847012345?text=Hi%20%26%20bye')
    expect(whatsAppLink('+91 98470-12345', 'x')).toBe('https://wa.me/919847012345?text=x')
    expect(whatsAppLink('09847012345', 'x')).toBe('https://wa.me/919847012345?text=x')
    expect(whatsAppLink('+971 50 123 4567', 'x')).toBe('https://wa.me/971501234567?text=x')
    expect(whatsAppLink('12345', 'x')).toBeNull()
    expect(whatsAppLink('', 'x')).toBeNull()
  })

  it('opens the mail app with subject and body, address optional', () => {
    expect(emailLink(' a@b.in ', 'Quotation QT/0001', 'Line 1\nLine 2')).toBe('mailto:a@b.in?subject=Quotation%20QT%2F0001&body=Line%201%0ALine%202')
    expect(emailLink('', 'S', 'B')).toBe('mailto:?subject=S&body=B')
    expect(looksLikeEmail('a@b.in')).toBe(true)
    expect(looksLikeEmail('a@b')).toBe(false)
  })
})
