import { describe, expect, it } from 'vitest'
import { monthStart, TALLY_LEDGERS, tallyUrl } from './tally'

describe('Export for Tally', () => {
  it('starts at the first of the month', () => {
    expect(monthStart('2026-11-29')).toBe('2026-11-01')
  })

  it('asks the server for the dates and the ledger names', () => {
    const url = tallyUrl('2026-11-01', '2026-11-29', TALLY_LEDGERS)
    expect(url).toContain('from=2026-11-01&to=2026-11-29')
    expect(url).toContain('roundOffLedger=Round+Off')
  })
})
