import { queryString } from '../../shared/api/http'

/** The ledger names Mostrar's Tally uses (spec §10). The starting names are the usual ones; the accountant corrects them once. */
export const TALLY_LEDGERS = {
  salesLedger: 'Sales',
  cgstLedger: 'Output CGST',
  sgstLedger: 'Output SGST',
  igstLedger: 'Output IGST',
  roundOffLedger: 'Round Off',
  cashLedger: 'Cash',
}
export type Ledgers = typeof TALLY_LEDGERS

export const LABELS: Record<keyof Ledgers, string> = {
  salesLedger: 'Sales ledger',
  cgstLedger: 'CGST ledger',
  sgstLedger: 'SGST ledger',
  igstLedger: 'IGST ledger',
  roundOffLedger: 'Round off ledger',
  cashLedger: 'Cash ledger',
}

export const STORE = 'tally.ledgers'

export function savedLedgers(): Ledgers {
  try {
    return { ...TALLY_LEDGERS, ...(JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Ledgers>) }
  } catch {
    return TALLY_LEDGERS
  }
}

/** First day of this month (IST today) as yyyy-mm-dd. */
export const monthStart = (today: string) => `${today.slice(0, 8)}01`

export const tallyUrl = (from: string, to: string, ledgers: Ledgers) => `/api/tally/export?${queryString({ from, to, ...ledgers })}`

