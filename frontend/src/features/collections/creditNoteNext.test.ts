import { expect, it } from 'vitest'
import type { Order } from '../orders/ordersApi'
import { creditNoteDone, creditNoteNext } from './creditNoteNext'

it('a credit note is done, or stopped when cancelled (tasks G.6, H.5)', () => {
  expect(creditNoteDone('Issued', 0)).toEqual({ kind: 'done', text: 'The credit note is made and taken off the invoice.' })
  expect(creditNoteDone('Issued', 50)).toEqual({ kind: 'done', text: 'The credit note is made. ₹50.00 of it went to the customer as credit.' })
  expect(creditNoteDone('Cancelled', 0)).toEqual({ kind: 'stopped', text: 'The credit note was cancelled.' })
})

it('goods to bill again lead to Make invoice until they are billed (task H.4)', () => {
  const note = { status: 'Issued', billAgain: true } as const
  const order = (canInvoice: boolean, leftToBill = true, status = 'Dispatched') => ({ status, canInvoice, progress: { leftToBill } }) as Order
  const text = 'make the invoice for what is left to bill on the order'
  expect(creditNoteNext(note, order(true), 'Accounts')).toEqual({ state: { kind: 'next', text }, main: 'invoice' })
  expect(creditNoteNext(note, order(false), 'Accounts')).toEqual({ state: { kind: 'waiting', who: 'Accounts', text }, main: null })
  expect(creditNoteNext(note, order(true, false), 'Accounts')).toBeNull()
  expect(creditNoteNext(note, order(false, true, 'OnHold'), 'Accounts')).toBeNull()
  expect(creditNoteNext(note, undefined, 'Accounts')).toBeNull()
  expect(creditNoteNext({ ...note, billAgain: false }, order(true), 'Accounts')).toBeNull()
  expect(creditNoteNext({ ...note, status: 'Cancelled' }, order(true), 'Accounts')).toBeNull()
})
