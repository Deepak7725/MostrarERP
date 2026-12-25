import { describe, expect, it } from 'vitest'
import { leadMainAction, leadNext, type LeadAction } from './leadActions'
import { customerNext } from './customerNext'
import type { LeadStatus } from './leadsApi'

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

/** Every yes/no mix of the given names. */
const mixes = <K extends string>(names: K[]): Record<K, boolean>[] =>
  Array.from({ length: 2 ** names.length }, (_, i) => Object.fromEntries(names.map((n, bit) => [n, Boolean(i & (2 ** bit))])) as Record<K, boolean>)

describe('the next-step lines (task G.6)', () => {
  const who: Record<LeadAction, string> = { newDesign: 'Salesperson', openDesign: 'Salesperson', newQuotation: 'Salesperson', convert: 'Salesperson', followUp: 'Salesperson' }

  it('a lead has one in every status, for every mix of rights, with its button', () => {
    const statuses: Record<LeadStatus, true> = { New: true, Contacted: true, RequirementTaken: true, Quoted: true, OnHold: true, Won: true, Lost: true }
    for (const status of Object.keys(statuses) as LeadStatus[]) {
      for (const can of mixes(Object.keys(who) as LeadAction[])) {
        const { state, main } = leadNext(status, can, who)
        expect(state.text).not.toBe('')
        expect(main !== null).toBe(state.kind === 'next')
      }
    }
    expect(leadNext('Quoted', mixes(Object.keys(who) as LeadAction[])[0], who).state).toEqual({ kind: 'waiting', who: 'Salesperson', text: 'ask the customer about the quotation' })
  })

  it('a lead never waits for a design when the Site designer is off', () => {
    const { newDesign: _n, openDesign: _o, ...on } = who
    expect(leadNext('New', mixes(Object.keys(who) as LeadAction[])[0], on).state.text).toBe('call the customer and note what they say')
  })

  it('a customer: overdue money first, then new work', () => {
    const names = { receive: 'Accounts', newDesign: 'Salesperson', newQuotation: 'Salesperson' }
    const yes = { useCredit: true, receive: true, newDesign: true, newQuotation: true }
    const no = { useCredit: false, receive: false, newDesign: false, newQuotation: false }
    const sees = (overdue: number | null, can: typeof yes, isActive = true, credit = 0) => {
      const { state, main } = customerNext({ isActive, overdue, credit }, can, names)
      return `${main ?? '-'} | ${state.kind === 'waiting' ? `Waiting for ${state.who}` : state.kind}: ${state.text}`
    }
    expect(sees(500, yes)).toBe('receive | next: receive the ₹500.00 that is overdue')
    expect(sees(500, yes, true, 80)).toBe("useCredit | next: use the customer's credit of ₹80.00 on the overdue invoice") // before asking for money (task H.3)
    expect(sees(500, { ...yes, useCredit: false }, true, 80)).toBe('receive | next: receive the ₹500.00 that is overdue')
    expect(sees(0, no, true, 80)).toBe('- | done: No payment is overdue.')
    expect(sees(500, yes, false)).toBe('receive | next: receive the ₹500.00 that is overdue')
    expect(sees(500, { ...yes, receive: false })).toBe('newDesign | next: start a shop design for new work')
    expect(sees(0, { ...yes, newDesign: false })).toBe('newQuotation | next: make a quotation for new work')
    expect(sees(500, no)).toBe('- | Waiting for Accounts: receive the ₹500.00 that is overdue')
    expect(sees(0, no)).toBe('- | done: No payment is overdue.')
    expect(sees(null, no)).toBe('- | Waiting for Salesperson: start a shop design for new work')
    expect(sees(0, yes, false)).toBe('- | stopped: This customer is switched off.')
  })
})
