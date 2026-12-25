import { expect, it } from 'vitest'
import { quantityErrors, startQuantities } from './closeShortRules'
import type { CloseShortLine } from './ordersApi'

const line = (more: Partial<CloseShortLine>): CloseShortLine =>
  ({ orderLineId: 1, isCharge: false, description: 'Tray', unit: 'Nos', ordered: 10, billed: 0, sent: 4, least: 4, suggested: 4, ...more })

it('starts with the server\'s number, and empty where it is not known (task H.3)', () => {
  expect(startQuantities([line({}), line({ orderLineId: 2, sent: null, suggested: null, least: 0 }), line({ orderLineId: 3, sent: 0, suggested: 0, least: 0 })])).toEqual({ 1: '4', 2: '', 3: '0' })
})

it('keeps each quantity between what went out or was billed and what was ordered', () => {
  const says = (text: string, more: Partial<CloseShortLine> = {}) => quantityErrors([line(more)], { 1: text })[1]
  expect(['4', '10', '4.125'].map((t) => says(t))).toEqual([undefined, undefined, undefined])
  expect(says('')).toBe('Type how many were sent.')
  expect(says('', { isCharge: true })).toBe('Type the quantity to keep.')
  expect(says('4.1234')).toBe('Enter 0 or more, like 2 or 1.5.')
  expect(says('11')).toBe('Only 10 ordered.')
  expect(says('3')).toBe('4 sent already, so not lower.')
  expect(says('3', { billed: 5, least: 5 })).toBe('5 billed already, so not lower.')
})
