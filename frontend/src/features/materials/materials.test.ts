import { describe, expect, it } from 'vitest'
import { materialSchema, toInput, toValues } from './materialSchema'

const base = { ...toValues(null, '2026-11-28'), code: 'MDF-18', name: 'MDF board', categoryId: '1', unitId: '2' }

describe('material form', () => {
  it('needs no opening stock, and sends none when the quantity is empty', () => {
    expect(materialSchema.safeParse(base).success).toBe(true)
    const input = toInput({ ...base, openingRate: '99' }, null)
    expect([input.openingQuantity, input.openingRate, input.openingDate]).toEqual([null, null, null])
  })

  it('asks for a rate once an opening quantity is typed', () => {
    const r = materialSchema.safeParse({ ...base, openingQuantity: '25.5' })
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.path.join('.'))).toEqual(['openingRate'])
    const input = toInput({ ...base, openingQuantity: '25.5', openingRate: '1250', minimumStock: '10' }, 3)
    expect(input).toMatchObject({ openingQuantity: 25.5, openingRate: 1250, openingDate: '2026-11-28', minimumStock: 10, hsnCodeId: null, version: 3 })
  })

  it('refuses more than three decimals in a quantity', () => {
    expect(materialSchema.safeParse({ ...base, minimumStock: '1.2345' }).success).toBe(false)
  })
})
