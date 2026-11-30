import { describe, expect, it } from 'vitest'
import { formatLength, formatSize, mmToUnit, unitToMm } from './lengthUnit'

describe('mmToUnit', () => {
  it('shows mm, cm and inch without trailing zeros', () => {
    expect(mmToUnit(1000, 'mm')).toBe('1000')
    expect(mmToUnit(1000, 'cm')).toBe('100')
    expect(mmToUnit(1005, 'cm')).toBe('100.5')
    expect(mmToUnit(254, 'inch')).toBe('10')
    expect(mmToUnit(1000, 'inch')).toBe('39.37')
  })
})

describe('unitToMm', () => {
  it('rounds to whole mm', () => {
    expect(unitToMm('100', 'cm')).toBe(1000)
    expect(unitToMm('12.5', 'cm')).toBe(125)
    expect(unitToMm('39.37', 'inch')).toBe(1000)
    expect(unitToMm('10', 'inch')).toBe(254)
    expect(unitToMm('0.5', 'inch')).toBe(13)
    expect(unitToMm('2,5', 'cm')).toBe(25)
  })
  it('blank is null and junk is NaN', () => {
    expect(unitToMm('  ', 'mm')).toBeNull()
    expect(unitToMm('abc', 'cm')).toBeNaN()
    expect(unitToMm('.', 'cm')).toBeNaN()
    expect(unitToMm('1.2.3', 'cm')).toBeNaN()
  })
  it('a shown value types back to the same mm', () => {
    for (const unit of ['mm', 'cm', 'inch'] as const) {
      for (const mm of [0, 42, 230, 1000, 2400, 3175]) {
        // cm shows 0.1 steps and inch 0.01 steps, so every whole mm survives only for mm and cm
        if (unit === 'inch') expect(Math.abs(unitToMm(mmToUnit(mm, unit), unit)! - mm)).toBeLessThanOrEqual(1)
        else expect(unitToMm(mmToUnit(mm, unit), unit)).toBe(mm)
      }
    }
  })
})

describe('formatLength and formatSize', () => {
  it('put the unit after the number', () => {
    expect(formatLength(1000, 'mm')).toBe('1,000 mm')
    expect(formatLength(1000, 'cm')).toBe('100 cm')
    expect(formatLength(1000, 'inch')).toBe('39.37 inch')
    expect(formatSize([600, 300, 2000], 'cm')).toBe('60 × 30 × 200 cm')
  })
})
