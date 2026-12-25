/**
 * Where a column goes in a phone row (design system §4 Table). First line: `title` … `status`, with `amount` under the status
 * (beside the title when the row has no status). Under them, one after the other: `plain` values (a date, a person: clear
 * without a word) and `fact`s ("Due 24-Jan-2027", the header as its word). `actions`: the row's buttons, last.
 * `hidden`: not in the phone row; only for what the record itself shows.
 */
export type PhoneRole = 'title' | 'status' | 'amount' | 'plain' | 'fact' | 'actions' | 'hidden'

/** A column that says nothing keeps its value and its word, so no list loses anything by accident. */
export function phoneRole(c: { id: string; phone?: PhoneRole; primary?: boolean }): PhoneRole {
  if (c.phone) return c.phone
  if (c.primary) return 'title'
  return c.id === 'status' || c.id === 'actions' ? c.id : 'fact'
}
