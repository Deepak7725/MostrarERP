import { describe, expect, it } from 'vitest'
import { formatCell } from './reportFormat'

describe('report cells', () => {
  it('formats each kind of value', () => {
    expect(formatCell(48380, 'money')).toBe('₹48,380.00')
    expect(formatCell('2026-11-05', 'date')).toBe('05-Nov-2026')
    expect(formatCell('2026-11-01', 'month')).toBe('Nov 2026')
    expect(formatCell(33.3, 'percent')).toBe('33.3%')
    expect(formatCell(null, 'text')).toBe('—')
    expect(formatCell('Website', 'text')).toBe('Website')
  })
})
