import { expect, it } from 'vitest'
import { invoiceNext, missingHsn, sentNote } from './invoiceNext'
import type { Invoice, InvoiceStatus } from './invoicesApi'

const STATUSES = Object.keys({ Draft: 1, Raised: 1, PartPaid: 1, Paid: 1, Cancelled: 1 } satisfies Record<InvoiceStatus, 1>) as InvoiceStatus[]
const who = { raise: 'Accounts', receive: 'Accounts', resume: 'Salesperson' }
const inv = (status: InvoiceStatus, can = true, hsnCode: string | null = '4421') =>
  ({ status, canEdit: can, canRaise: can, canReceivePayment: can, canUseCredit: false, creditAvailable: 0, balance: 118, lines: [{ quantity: 2, hsnCode }] as Invoice['lines'], creditNotes: [] as Invoice['creditNotes'], totals: { grandTotal: 118 } as Invoice['totals'] })
/** "main button | the line" */
const sees = (i: ReturnType<typeof inv>, dirty = false, order = 'Dispatched', mayResume = true) => {
  const n = invoiceNext(i, dirty, who, order, mayResume)
  return n.done !== undefined ? `${n.done.kind}: ${n.done.text}` : `${n.main ?? '-'} | ${n.state.kind}: ${n.state.text}`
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
  expect(sees(inv('Draft'), false, 'Cancelled')).toBe('stopped: This draft cannot be raised any more.')
  expect(sees(inv('Raised'))).toBe('pay | next: receive ₹118.00')
  expect(sees(inv('PartPaid', false))).toBe('- | waiting: receive the balance of ₹118.00')
  expect(sees(inv('Paid'))).toBe('done: The invoice is paid.')
  expect(sees({ ...inv('Paid'), totals: { grandTotal: 0 } as Invoice['totals'] })).toBe('done: Nothing to pay: the invoice total is ₹0.')
  const credited = (...amounts: number[]) => sees({ ...inv('Paid'), creditNotes: amounts.map((amount, id) => ({ id, number: `CN/${id}`, date: '2026-12-20', amount, billAgain: true })) })
  expect(credited(100.1)).toBe('done: The invoice is paid.')
  expect(credited(100.1, 17.9)).toBe('done: The whole invoice is credited back.')
  expect(sees(inv('Cancelled'))).toBe('stopped: The invoice was cancelled.')
})

it('the customer\'s free credit goes in before anyone asks for money (task H.3)', () => {
  const credit = (creditAvailable: number, can = true) => ({ ...inv('Raised', can), creditAvailable, canUseCredit: can })
  expect(sees(credit(500))).toBe("credit | next: use ₹118.00 of the customer's credit for the balance")
  expect(sees(credit(100.5))).toBe("credit | next: use ₹100.50 of the customer's credit for the balance; ₹17.50 is still to receive after that")
  expect(sees(credit(500, false))).toBe("- | waiting: use ₹118.00 of the customer's credit for the balance")
  // A paid wrong invoice (task H.4): nothing impossible is named, whatever credit there is.
  expect(sees({ ...credit(500), ...{ status: 'Paid' as const } })).toBe('done: The invoice is paid.')
})

it.each(STATUSES)('%s: always a line, and a button whenever it says Next', (status) => {
  for (const can of [true, false]) for (const dirty of [true, false]) for (const order of [undefined, 'Ready', 'OnHold', 'Cancelled']) {
    const n = invoiceNext(inv(status, can), dirty, who, order, can)
    if (n.done !== undefined) { expect(n.done.text).toMatch(/\.$/); continue }
    expect(n.state.text).not.toBe('')
    expect(n.main !== null).toBe(n.state.kind === 'next')
  }
})

it('says what was sent beside a draft line, and only what is known (task H.2)', () => {
  expect(sentNote({ sent: null, ordered: 4, leftToBill: 4 }, 4)).toBeNull()
  expect(sentNote({ sent: 0, ordered: 4, leftToBill: 4 }, 4)).toEqual({ text: 'not sent yet', over: null })
  expect(sentNote({ sent: 2, ordered: 4, leftToBill: 4 }, 2)).toEqual({ text: '2\u00a0sent', over: null })
  expect(sentNote({ sent: 2, ordered: 4, leftToBill: 4 }, 3)?.over).toBe('More than was sent.')
  expect(sentNote({ sent: 3, ordered: 4, leftToBill: 2 }, 2)?.over).toBe('More than was sent: 1 sent and not yet billed.')
  expect(sentNote({ sent: 1, ordered: 4, leftToBill: 2 }, 1)?.over).toBe('More than was sent: 0 sent and not yet billed.')
  expect(sentNote({ sent: 1, ordered: 4, leftToBill: 4 }, NaN)?.over).toBeNull()
})
