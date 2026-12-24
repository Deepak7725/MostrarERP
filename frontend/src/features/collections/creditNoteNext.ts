import { formatINR } from '../../shared/lib/format'
import type { CreditNoteStatus } from './collectionsApi'

/** A credit note has no step of its own: its next-step line is always All done (task G.6). `credit`: the part that did not fit the invoice's balance. */
export function creditNoteDone(status: CreditNoteStatus, credit: number): string {
  switch (status) {
    case 'Issued': return credit > 0 ? `The credit note is made. ${formatINR(credit)} of it went to the customer as credit.` : 'The credit note is made and taken off the invoice.'
    case 'Cancelled': return 'The credit note was cancelled.'
  }
}
