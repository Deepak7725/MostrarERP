import { ApiError } from '../../shared/api/http'

/** A failed save (task F.48): `fields` go beside their boxes; `message` always says why, as a refused field may have no box on the screen. */
export function saveProblem(err: unknown, what: string): { fields: Record<string, string>; message: string } {
  const error = err instanceof ApiError ? err : new ApiError(0, { detail: 'Something went wrong. Try again.' })
  const fields = error.fieldErrors
  const reason = [...new Set(Object.values(fields))].filter(Boolean).join(' ') || error.message
  return { fields, message: error.problem.code === 'stale' ? `${reason} Copy anything you typed, then open the ${what} again.` : reason }
}

/** Zero rows are not sent, so the server's "allocations[1].amount" is the second row SENT. Names it by its record instead: "allocations[<id>]". */
export function rowErrors(fields: Record<string, string>, list: string, sentIds: number[]): Record<string, string> {
  return Object.fromEntries(Object.entries(fields).map(([key, text]) => {
    const row = key.startsWith(`${list}[`) ? sentIds[parseInt(key.slice(list.length + 1))] : undefined
    return [row === undefined ? key : `${list}[${row}]`, text]
  }))
}
