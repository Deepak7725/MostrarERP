import { describe, expect, it } from 'vitest'
import { hsnSchema, masterItemSchema, taxRateSchema } from './schemas'
import { normalizeHsn, parseRate } from './taxListsApi'

// Settings → Tax and Lists (task 0.10): the same rules as the API, so errors show beside the box before saving.

describe('parseRate', () => {
  it('takes 0 to 100 with at most two decimals', () => {
    expect(parseRate('18')).toBe(18)
    expect(parseRate(' 0.25 ')).toBe(0.25)
    expect(parseRate('100')).toBe(100)
    expect(parseRate('0')).toBe(0)
  })

  it('refuses the rest', () => {
    for (const bad of ['', '101', '0.125', '-5', '18%', 'abc']) expect(parseRate(bad)).toBeNull()
  })
})

describe('normalizeHsn', () => {
  it('keeps 4, 6 or 8 digits and drops spaces', () => {
    expect(normalizeHsn('4819')).toBe('4819')
    expect(normalizeHsn('7113 19')).toBe('711319')
    expect(normalizeHsn('9954 6800')).toBe('99546800')
  })

  it('refuses other lengths and letters', () => {
    for (const bad of ['', '481', '48191', '48A9', '1234567']) expect(normalizeHsn(bad)).toBeNull()
  })
})

describe('schemas', () => {
  it('checks a rate, a code and a list item', () => {
    expect(taxRateSchema.safeParse({ rate: '18', isActive: true }).success).toBe(true)
    expect(taxRateSchema.safeParse({ rate: '0.125', isActive: true }).success).toBe(false)
    expect(hsnSchema.safeParse({ code: '995468', description: 'Installation', defaultTaxRateId: '', isActive: true }).success).toBe(true)
    expect(hsnSchema.safeParse({ code: '995468', description: ' ', defaultTaxRateId: '', isActive: true }).success).toBe(false)
    expect(masterItemSchema.safeParse({ name: 'Velvet', code: '', isActive: true }).success).toBe(true)
    expect(masterItemSchema.safeParse({ name: '  ', code: '', isActive: true }).success).toBe(false)
  })
})
