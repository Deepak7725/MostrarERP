import { describe, expect, it } from 'vitest'
import { formatDate, formatINR, formatNumber } from './format'

describe('format', () => {
  it('formats rupees with Indian grouping', () => {
    expect(formatINR(121422)).toBe('₹1,21,422.00')
    expect(formatINR(121422, { whole: true })).toBe('₹1,21,422')
    expect(formatNumber(1245600)).toBe('12,45,600')
  })

  it('formats dates as dd-MMM-yyyy in India time', () => {
    expect(formatDate('2026-11-17')).toBe('17-Nov-2026')
    // 20:00 UTC on 17 Nov is already 18 Nov in IST.
    expect(formatDate('2026-11-17T20:00:00Z')).toBe('18-Nov-2026')
  })
})
