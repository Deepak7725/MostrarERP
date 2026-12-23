import type { ReceiptOptions } from './receiptsApi'

/** An amount as the Amount box holds it: whole paise, so 1000.1 − 999.8 is "0.3" and not "0.30000000000006821". */
export const paiseText = (amount: number): string => String(Math.round(amount * 100) / 100)

/** What "Full balance" fills in: the invoice the box was opened from, else all the customer owes. Never above what they owe. */
export function fullBalance(account: { owed: number; openInvoices: { id: number; balance: number }[] } | undefined, invoiceId?: number): number {
  if (!account) return 0
  if (invoiceId === undefined) return account.owed
  return Math.min(account.openInvoices.find((i) => i.id === invoiceId)?.balance ?? 0, account.owed)
}

/** The bank account in the box: the one picked, or the only one there is. */
export const bankChoice = (options: ReceiptOptions | undefined, picked: string): string =>
  picked || (options?.bankAccounts.length === 1 ? String(options.bankAccounts[0].id) : '')
