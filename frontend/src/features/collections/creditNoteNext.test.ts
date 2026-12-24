import { expect, it } from 'vitest'
import { creditNoteDone } from './creditNoteNext'

it('a credit note says All done in both statuses (task G.6)', () => {
  expect(creditNoteDone('Issued', 0)).toBe('The credit note is made and taken off the invoice.')
  expect(creditNoteDone('Issued', 50)).toBe('The credit note is made. ₹50.00 of it went to the customer as credit.')
  expect(creditNoteDone('Cancelled', 0)).toBe('The credit note was cancelled.')
})
