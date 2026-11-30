import { describe, expect, it } from 'vitest'
import { cmToMm, fitWithin, formField, mmToCm, percentSchema, priceRange, productSchema, sizeText, toInput, toValues, type ProductValues } from './productSchema'
import type { Product } from './productsApi'

const valid = (): ProductValues => ({
  ...toValues(null),
  code: 'uvi-n30',
  name: 'UVI neck bust',
  categoryId: '1',
  unitId: '2',
  hsnCodeId: '3',
  taxRateId: '4',
  variants: [{ variantId: null, label: 'Standard', length: '', width: '', height: '300', salePrice: '1250', costPrice: '', isActive: true }],
})

describe('sizes', () => {
  it('turns cm into whole mm and back', () => {
    expect(cmToMm('30')).toBe(300)
    expect(cmToMm('12.5')).toBe(125)
    expect(cmToMm(' ')).toBeNull()
    expect(mmToCm(125)).toBe('12.5')
    expect(mmToCm(null)).toBe('')
  })

  it('prints a size line, skipping blanks', () => {
    expect(sizeText({ lengthMm: 300, widthMm: 125, heightMm: 300 })).toBe('30 × 12.5 × 30 cm')
    expect(sizeText({ lengthMm: null, widthMm: null, heightMm: 300 })).toBe('30 cm')
    expect(sizeText({ lengthMm: null, widthMm: null, heightMm: null })).toBe('')
  })
})

describe('product form', () => {
  it('starts a new product with one "Standard" size', () => {
    const v = toValues(null)
    expect(v.variants).toHaveLength(1)
    expect(v.variants[0].label).toBe('Standard')
  })

  it('accepts a complete product and builds the request in mm and numbers', () => {
    const parsed = productSchema.safeParse(valid())
    expect(parsed.success).toBe(true)
    const input = toInput(valid(), null)
    expect(input).toMatchObject({ code: 'uvi-n30', categoryId: 1, modelId: null, version: null })
    expect(input.variants[0]).toMatchObject({ id: null, heightMm: 300, lengthMm: null, salePrice: 1250, costPrice: null })
  })

  it('needs a size, a valid price, and no two sizes with one name', () => {
    expect(productSchema.safeParse({ ...valid(), variants: [] }).success).toBe(false)
    const bad = { ...valid(), variants: [{ ...valid().variants[0], salePrice: '12.345' }] }
    expect(productSchema.safeParse(bad).success).toBe(false)
    const twice = { ...valid(), variants: [valid().variants[0], { ...valid().variants[0], label: ' STANDARD ' }] }
    const result = productSchema.safeParse(twice)
    expect(result.success).toBe(false)
    expect(result.error?.issues.some((i) => i.path.join('.') === 'variants.1.label')).toBe(true)
  })

  it('refuses an active product whose sizes are all off', () => {
    const off = { ...valid(), variants: [{ ...valid().variants[0], isActive: false }] }
    expect(productSchema.safeParse(off).success).toBe(false)
    expect(productSchema.safeParse({ ...off, isActive: false }).success).toBe(true)
  })

  it('keeps the ids and cost of a saved product when it is edited', () => {
    const product = {
      id: 5, code: 'A1', name: 'A', categoryId: 1, category: 'c', modelId: 7, model: 'm', unitId: 2, unit: 'Nos', hsnCodeId: 3, hsnCode: '9403',
      taxRateId: 4, gst: 'GST 18%', description: null, finishIds: [9], colourIds: [], mainPhotoId: null, isActive: true, canEdit: true, version: 3,
      variants: [{ id: 11, label: 'H 30 cm', lengthMm: null, widthMm: null, heightMm: 300, salePrice: 1000, costPrice: 600, isActive: true }],
    } satisfies Product
    const values = toValues(product)
    expect(values.variants[0]).toMatchObject({ variantId: 11, height: '300', costPrice: '600' })
    expect(toInput(values, product.version)).toMatchObject({ modelId: 7, finishIds: [9], version: 3 })
  })

  it('maps server field names onto form fields', () => {
    expect(formField('variants[2].salePrice')).toBe('variants.2.salePrice')
    expect(formField('code')).toBe('code')
  })
})

describe('price update', () => {
  it('takes a percentage between -90 and +100, not zero', () => {
    for (const ok of ['5', '+5', '-10', '2.5', '100', '-90']) expect(percentSchema.safeParse(ok).success, ok).toBe(true)
    for (const bad of ['', '0', '0.0', 'abc', '101', '-91', '1.234']) expect(percentSchema.safeParse(bad).success, bad).toBe(false)
  })

  it('shows one price or a range', () => {
    expect(priceRange(1000, 1000)).toContain('1,000')
    expect(priceRange(1000, 1200)).toContain('–')
    expect(priceRange(null, null)).toBe('—')
  })
})

describe('photos', () => {
  it('shrinks to 1600 px on the longest side and never enlarges', () => {
    expect(fitWithin(3200, 2400, 1600)).toEqual({ width: 1600, height: 1200 })
    expect(fitWithin(1200, 3000, 1600)).toEqual({ width: 640, height: 1600 })
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 })
  })
})
