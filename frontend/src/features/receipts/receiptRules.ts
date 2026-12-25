import { formatINR } from '../../shared/lib/format'
import type { ReceiptOptions } from './receiptsApi'

/** An amount as the Amount box holds it: whole paise, so 1000.1 − 999.8 is "0.3" and not "0.30000000000006821". */
export const paiseText = (amount: number): string => String(Math.round(amount * 100) / 100)

/**
 * The next step where the customer has free credit (task H.3): it goes in before anyone asks them for money. `most`: what the Use
 * credit box starts with, never above what is left on the record. `due`: the advance or the balance this is about.
 */
export function creditText(credit: number, most: number, due: number, what: 'advance' | 'balance'): string {
  const use = Math.min(credit, most)
  const rest = Number(paiseText(due - use))
  return `use ${formatINR(use)} of the customer's credit for the ${what}${rest > 0 ? `; ${formatINR(rest)} is still to receive after that` : ''}`
}

/** What "Full balance" fills in: the invoice the box was opened from, else all the customer owes. Never above what they owe. */
export function fullBalance(account: { owed: number; openInvoices: { id: number; balance: number }[] } | undefined, invoiceId?: number): number {
  if (!account) return 0
  if (invoiceId === undefined) return account.owed
  return Math.min(account.openInvoices.find((i) => i.id === invoiceId)?.balance ?? 0, account.owed)
}

const LAST_MODE = 'mostrar.paymentMode'

/** The payment mode last used on this device, when it is still in the list (task G.1). */
export function lastMode(options: ReceiptOptions | undefined): string {
  try {
    const id = localStorage.getItem(LAST_MODE) ?? ''
    return options?.modes.some((m) => String(m.id) === id) ? id : ''
  } catch {
    return '' // storage is off
  }
}

export function keepMode(id: string) {
  try {
    localStorage.setItem(LAST_MODE, id)
  } catch {
    // storage is off: it is chosen by hand next time
  }
}

/** The bank account in the box: the one picked, or the only one there is. */
export const bankChoice = (options: ReceiptOptions | undefined, picked: string): string =>
  picked || (options?.bankAccounts.length === 1 ? String(options.bankAccounts[0].id) : '')
