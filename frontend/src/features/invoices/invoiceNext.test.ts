import { expect, it } from 'vitest'
import { invoiceNext, missingHsn } from './invoiceNext'
import type { Invoice, InvoiceStatus } from './invoicesApi'

const STATUSES = Object.keys({ Draft: 1, Raised: 1, PartPaid: 1, Paid: 1, Cancelled: 1 } satisfies Record<InvoiceStatus, 1>) as InvoiceStatus[]
const who = { raise: 'Accounts', receive: 'Accounts', resume: 'Salesperson' }
const inv = (status: InvoiceStatus, can = true, hsnCode: string | null = '4421') =>
  ({ status, canEdit: can, canRaise: can, canReceivePayment: can, balance: 118, lines: [{ quantity: 2, hsnCode }] as Invoice['lines'] })
/** "main button | the line" */
const sees = (i: ReturnType<typeof inv>, dirty = false, order = 'Dispatched', mayResume = true) => {
  const n = invoiceNext(i, dirty, who, order, mayResume)
  return n.done !== undefined ? n.done : `${n.main ?? '-'} | ${n.state.kind}: ${n.state.text}`
}

it('says what is next on an invoice in every status (task G.6)', () => {
  expect(sees(inv('Draft'))).toBe('raise | next: check the quantities, then raise it')
  expect(sees(inv('Draft'), true)).toBe('raise | next: save your changes, then raise it')
  expect(sees(inv('Draft', true, null))).toBe('raise | next: type the missing HSN/SAC codes and save, then raise it')
  expect([missingHsn(inv('Draft')), missingHsn(inv('Draft', true, null)), missingHsn({ lines: [{ quantity: 0, hsnCode: null }] as Invoice['lines'] })]).toEqual([false, true, false])
  expect(sees({ ...inv('Draft'), canRaise: false })).toBe('raise | next: type the quantities to bill and save, then raise it')
  expect(sees(inv('Draft', false))).toBe('- | waiting: check the invoice and raise it')
  expect(sees(inv('Draft'), false, 'OnHold')).toBe('openOrder | next: resume the order; it is on hold')
  expect(sees(inv('Draft'), false, 'OnHold', false)).toBe('- | waiting: resume the order; it is on hold')
  expect(sees(inv('Draft'), false, 'Cancelled')).toBe('This draft cannot be raised any more.')
  expect(sees(inv('Raised'))).toBe('pay | next: receive ₹118.00')
  expect(sees(inv('PartPaid', false))).toBe('- | waiting: receive the balance of ₹118.00')
  expect(sees(inv('Paid'))).toBe('The invoice is paid.')
  expect(sees(inv('Cancelled'))).toBe('The invoice was cancelled.')
})

it.each(STATUSES)('%s: always a line, and a button whenever it says Next', (status) => {
  for (const can of [true, false]) for (const dirty of [true, false]) for (const order of [undefined, 'Ready', 'OnHold', 'Cancelled']) {
    const n = invoiceNext(inv(status, can), dirty, who, order, can)
    if (n.done !== undefined) { expect(n.done).toMatch(/\.$/); continue }
    expect(n.state.text).not.toBe('')
    expect(n.main !== null).toBe(n.state.kind === 'next')
  }
})
