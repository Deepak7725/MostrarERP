import type { CloseShortLine } from './ordersApi'

/** The boxes as they open: the server's number, and empty where the job cards do not say (never 0). */
export const startQuantities = (lines: CloseShortLine[]): Record<number, string> =>
  Object.fromEntries(lines.map((l) => [l.orderLineId, l.suggested === null ? '' : String(l.suggested)]))

/** A quantity as typed: 0 or more, up to 3 decimals. Checked as text, because 2.01 * 1000 is not a whole number to a computer. */
export const QUANTITY_TEXT = /^\d{1,8}(\.\d{1,3})?$/

/** Order line id → what is wrong with its final quantity. */
export function quantityErrors(lines: CloseShortLine[], typed: Record<number, string>): Record<number, string> {
  const errors: Record<number, string> = {}
  for (const l of lines) {
    const text = (typed[l.orderLineId] ?? '').trim()
    if (!text) errors[l.orderLineId] = l.isCharge ? 'Type the quantity to keep.' : 'Type how many were sent.'
    else if (!QUANTITY_TEXT.test(text)) errors[l.orderLineId] = 'Enter 0 or more, like 2 or 1.5.'
    else if (Number(text) > l.ordered) errors[l.orderLineId] = `Only ${l.ordered} ordered.`
    else if (Number(text) < l.least) errors[l.orderLineId] = `${l.least} ${l.billed >= l.least ? 'billed' : 'sent'} already, so not lower.`
  }
  return errors
}
