import { expect, it } from 'vitest'
import { statusName } from './statusName'

it('a status reads as words before its name from Settings is loaded (task H.5)', () => {
  expect(['OnHold', 'PendingApproval', 'RequirementTaken', 'New', 'QC'].map((key) => statusName(undefined, key))).toEqual(['On hold', 'Pending approval', 'Requirement taken', 'New', 'QC'])
  expect(statusName([{ key: 'OnHold', name: 'Paused' }], 'OnHold')).toBe('Paused')
})
