import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatDuration, formatINR, formatINRShort, formatMonth, formatNumber } from './format'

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

  it('formats date and time in India time, 24-hour clock', () => {
    expect(formatDateTime('2026-11-17T20:05:00Z')).toBe('18-Nov-2026 01:35')
    expect(formatDateTime('2026-11-17T08:30:00Z')).toBe('17-Nov-2026 14:00')
  })

  it('says how long ago something started', () => {
    const now = new Date('2026-11-19T12:00:00Z')
    expect(formatDuration('2026-11-19T11:48:00Z', now)).toBe('12 minutes')
    expect(formatDuration('2026-11-19T09:59:00Z', now)).toBe('2 hours 1 minute')
    expect(formatDuration('2026-11-16T08:00:00Z', now)).toBe('3 days 4 hours')
  })

  it('shortens money for chart axes and names months', () => {
    expect(formatINRShort(0)).toBe('₹0')
    expect(formatINRShort(850)).toBe('₹850')
    expect(formatINRShort(12000)).toBe('₹12K')
    expect(formatINRShort(410000)).toBe('₹4.1L')
    expect(formatINRShort(25000000)).toBe('₹2.5Cr')
    expect(formatMonth('2026-11-01')).toBe('Nov 2026')
  })
})
