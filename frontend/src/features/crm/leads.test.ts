import { describe, expect, it } from 'vitest'
import { leadSchema } from './leadSchema'
import { STATUS_BADGE, statusName, todayIst, type LeadOptions } from './leadsApi'

const lead = {
  sourceId: '3', businessName: 'Ruby Jewels', contactName: 'Mr Raju', mobile: '98470 12345', email: '', city: 'Coimbatore',
  stateCode: '33', assignedToId: '1', nextFollowUpDate: '2999-01-01', notes: '',
}

const errorsOf = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[] }> } }) =>
  result.success ? [] : result.error!.issues.map((i) => String(i.path[0]))

describe('lead form rules (task 1.2)', () => {
  const required = leadSchema({ followUpRequired: true, savedFollowUp: null })

  it('accepts the short form and leaves email, city and notes blank', () => {
    expect(errorsOf(required.safeParse(lead))).toEqual([])
    expect(errorsOf(required.safeParse({ ...lead, mobile: '+91 98470-12345' }))).toEqual([])
  })

  it('needs source, showroom, contact, a 10-digit mobile and the state', () => {
    const empty = { ...lead, sourceId: '', businessName: ' ', contactName: '', mobile: '12345', stateCode: '' }
    expect(errorsOf(required.safeParse(empty)).sort()).toEqual(['businessName', 'contactName', 'mobile', 'sourceId', 'stateCode'])
    expect(errorsOf(required.safeParse({ ...lead, email: 'raju@' }))).toEqual(['email'])
  })

  it('needs a follow-up date when the Settings rule is on, never one in the past', () => {
    expect(errorsOf(required.safeParse({ ...lead, nextFollowUpDate: '' }))).toEqual(['nextFollowUpDate'])
    expect(errorsOf(leadSchema({ followUpRequired: false, savedFollowUp: null }).safeParse({ ...lead, nextFollowUpDate: '' }))).toEqual([])
    expect(errorsOf(required.safeParse({ ...lead, nextFollowUpDate: '2020-01-01' }))).toEqual(['nextFollowUpDate'])
    // An overdue date already saved may stay as it is.
    expect(errorsOf(leadSchema({ followUpRequired: true, savedFollowUp: '2020-01-01' }).safeParse({ ...lead, nextFollowUpDate: '2020-01-01' }))).toEqual([])
  })

  it('works out today in India and shows renamed statuses', () => {
    expect(todayIst(new Date('2026-11-20T18:29:00Z'))).toBe('2026-11-20')
    expect(todayIst(new Date('2026-11-20T18:31:00Z'))).toBe('2026-11-21')
    const options = { statuses: [{ key: 'RequirementTaken', name: 'Site visited', isOpen: true, canSetByHand: true }] } as LeadOptions
    expect(statusName(options, 'RequirementTaken')).toBe('Site visited')
    expect(statusName(undefined, 'Quoted')).toBe('Quoted')
    expect(STATUS_BADGE.Lost).toBe('bad')
    expect(STATUS_BADGE.Won).toBe('ok')
  })
})
