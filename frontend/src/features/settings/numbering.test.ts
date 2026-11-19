import { describe, expect, it } from 'vitest'
import { applyFormat, checkFormat } from './numberingApi'
import { numberingSchema } from './schemas'

// Task 0.9: the screen checks formats the same way as the API (Domain/Numbering/NumberFormat.cs).
describe('number formats', () => {
  it('fills the tokens', () => {
    expect(applyFormat('QT/{SEQ:4}', 1)).toBe('QT/0001')
    expect(applyFormat('QT/{SEQ:4}', 10000)).toBe('QT/10000')
    expect(applyFormat('QT/{BR}/{SEQ:3}', 5, 'cbe')).toBe('QT/CBE/005')
  })

  it('accepts good formats and refuses bad ones', () => {
    expect(checkFormat('QT/{SEQ:4}', false)).toBeNull()
    expect(checkFormat('QT/{BR}/{SEQ:4}', true)).toBeNull()
    expect(checkFormat('QT/0001', false)).toMatch(/exactly once/)
    expect(checkFormat('QT/{FY}/{SEQ:4}', false)).toMatch(/not a known token/)
    expect(checkFormat('QT #{SEQ:4}', false)).toMatch(/only letters/)
    expect(checkFormat('QT/{SEQ:4}', true)).toMatch(/add \{BR\}/)
  })

  it('never lets the next number go back to a used one', () => {
    const values = { format: 'QT/{SEQ:4}', perBranch: false, counters: [{ next: '5', lastUsed: 5 }] }
    expect(numberingSchema.safeParse(values).success).toBe(false)
    expect(numberingSchema.safeParse({ ...values, counters: [{ next: '6', lastUsed: 5 }] }).success).toBe(true)
  })
})
