import { formatNumber } from '../../shared/lib/format'

// Task 3.4: the checks of the Issue / Return box (the server checks again).

export type Kind = 'issue' | 'return'

/** A material the box offers: for an issue the store's stock, for a return what is still on the job. */
export interface MoveChoice {
  id: number
  label: string
  unit: string
  /** Stock on hand (issue) or net on the job (return). */
  available: number
}

export interface MoveRow {
  materialId: string
  quantity: string
}

/** Checks the box's rows; returns errors keyed `row.N.material` / `row.N.quantity` (empty = fine). */
export function checkMoveRows(rows: MoveRow[], kind: Kind, choices: MoveChoice[], allowNegative = false): Record<string, string> {
  const errors: Record<string, string> = {}
  const seen = new Set<string>()
  rows.forEach((r, i) => {
    const choice = choices.find((c) => String(c.id) === r.materialId)
    if (!choice) errors[`row.${i}.material`] = 'Choose the material.'
    else if (seen.has(r.materialId)) errors[`row.${i}.material`] = 'Each material only once.'
    seen.add(r.materialId)
    const q = Number(r.quantity)
    if (!r.quantity.trim() || !Number.isFinite(q) || q <= 0) errors[`row.${i}.quantity`] = 'Enter a quantity above 0.'
    else if (Math.round(q * 1000) !== q * 1000) errors[`row.${i}.quantity`] = 'Use at most three decimals.'
    else if (choice && q > choice.available && (kind === 'return' || !allowNegative))
      errors[`row.${i}.quantity`] = kind === 'return' ? `Only ${formatNumber(choice.available)} on this job.` : `Only ${formatNumber(choice.available)} in stock.`
  })
  return errors
}
