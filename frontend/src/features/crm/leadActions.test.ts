import { describe, expect, it } from 'vitest'
import { leadMainAction } from './leadActions'

const all = { newDesign: true, openDesign: true, newQuotation: true, convert: true, followUp: true }

describe('the main button of a lead', () => {
  it('is the next step at each status', () => {
    expect(leadMainAction('New', all)).toBe('newDesign')
    expect(leadMainAction('Contacted', all)).toBe('newDesign')
    expect(leadMainAction('RequirementTaken', all)).toBe('openDesign')
    expect(leadMainAction('RequirementTaken', { ...all, openDesign: false })).toBe('newQuotation')
    expect(leadMainAction('Quoted', all)).toBe('followUp')
    expect(leadMainAction('OnHold', all)).toBe('followUp')
  })

  it('falls back to what the person may do', () => {
    expect(leadMainAction('New', { ...all, newDesign: false })).toBe('followUp')
    expect(leadMainAction('RequirementTaken', { ...all, openDesign: false, newQuotation: false })).toBe('followUp')
    expect(leadMainAction('Quoted', { ...all, followUp: false })).toBe('convert')
    expect(leadMainAction('New', { newDesign: false, openDesign: false, newQuotation: false, convert: false, followUp: false })).toBeNull()
  })

  it('a closed lead has none, also when it can still be converted', () => {
    expect(leadMainAction('Won', all)).toBeNull()
    expect(leadMainAction('Lost', all)).toBeNull()
  })
})
