import { describe, expect, it } from 'vitest'
import { alertSchema, messageSchema, stageSchema, workflowRulesSchema } from './schemas'
import {
  channelNames, describeWhen, fillExample, formatDays, parseHalfDays, recipientNames, unknownPlaceholders, type AlertRule,
} from './workflowApi'

describe('workflow helpers (task 0.11)', () => {
  it('accepts stage days in half-day steps only', () => {
    expect(parseHalfDays('0.5')).toBe(0.5)
    expect(parseHalfDays(' 4 ')).toBe(4)
    expect(parseHalfDays('1.5')).toBe(1.5)
    expect(parseHalfDays('0')).toBeNull()
    expect(parseHalfDays('1.25')).toBeNull()
    expect(parseHalfDays('366')).toBeNull()
  })

  it('writes days in plain words', () => {
    expect(formatDays(0.5)).toBe('½ day')
    expect(formatDays(1)).toBe('1 day')
    expect(formatDays(2.5)).toBe('2½ days')
  })

  it('finds blanks the message does not know and fills the preview', () => {
    const allowed = ['{CustomerName}', '{DocNo}']
    expect(unknownPlaceholders('Hi {CustomerName} {Custmer} {Custmer}', allowed)).toEqual(['{Custmer}'])
    expect(unknownPlaceholders('A { lone } brace', allowed)).toEqual([])
    expect(fillExample('Hi {CustomerName}, {Unknown}')).toBe('Hi Lakshmi Jewellers, {Unknown}')
  })

  it('describes when an alert is sent', () => {
    expect(describeWhen({ when: '{days} days before the end', days: 2 })).toBe('2 days before the end')
    expect(describeWhen({ when: '{days} days before the end', days: 1 })).toBe('1 day before the end')
    expect(describeWhen({ when: 'When stock falls', days: null })).toBe('When stock falls')
  })

  it('lists who receives an alert and how', () => {
    const alert = { notifyResponsible: true, roleIds: [1], userIds: [7, 99], emailCopy: true, whatsAppCopy: false } as AlertRule
    expect(recipientNames(alert, [{ id: 1, name: 'Owner' }], [{ id: 7, name: 'Ravi' }])).toBe('Person responsible, Owner, Ravi')
    expect(recipientNames({ ...alert, notifyResponsible: false, roleIds: [], userIds: [] }, [], [])).toBe('Nobody')
    expect(channelNames(alert)).toBe('In app, email')
  })
})

describe('workflow forms (task 0.11)', () => {
  it('checks the rules card', () => {
    const ok = { quoteValidityDays: '15', advancePercent: '0', allowNegativeStock: false, followUpRequired: true, maxAttachmentMb: '10' }
    expect(workflowRulesSchema.safeParse(ok).success).toBe(true)
    expect(workflowRulesSchema.safeParse({ ...ok, quoteValidityDays: '0' }).success).toBe(false)
    expect(workflowRulesSchema.safeParse({ ...ok, advancePercent: '100.5' }).success).toBe(false)
    expect(workflowRulesSchema.safeParse({ ...ok, maxAttachmentMb: '0' }).success).toBe(false)
    expect(workflowRulesSchema.safeParse({ ...ok, maxAttachmentMb: '51' }).success).toBe(false)
    expect(stageSchema.safeParse({ name: 'QC', standardDays: '0.5', isActive: true, isQc: true }).success).toBe(true)
    expect(stageSchema.safeParse({ name: 'QC', standardDays: '0.3', isActive: true, isQc: false }).success).toBe(false)
  })

  it('refuses unknown blanks in message texts', () => {
    const schema = messageSchema(['{CustomerName}'])
    expect(schema.safeParse({ whatsAppText: 'Hi {CustomerName}', emailSubject: 'S', emailBody: 'B' }).success).toBe(true)
    const bad = schema.safeParse({ whatsAppText: 'Hi {Custmer}', emailSubject: 'S', emailBody: 'B' })
    expect(bad.success).toBe(false)
    expect(bad.error?.issues[0].path).toEqual(['whatsAppText'])
  })

  it('needs a recipient while an alert is on, and days for timed alerts', () => {
    const base = { isOn: true, notifyResponsible: false, emailCopy: false, whatsAppCopy: false, days: '', roleIds: [], userIds: [] }
    expect(alertSchema(false).safeParse(base).success).toBe(false)
    expect(alertSchema(false).safeParse({ ...base, isOn: false }).success).toBe(true)
    expect(alertSchema(false).safeParse({ ...base, roleIds: [3] }).success).toBe(true)
    expect(alertSchema(true).safeParse({ ...base, roleIds: [3] }).success).toBe(false)
    expect(alertSchema(true).safeParse({ ...base, roleIds: [3], days: '2' }).success).toBe(true)
  })
})
