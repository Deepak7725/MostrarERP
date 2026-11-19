import { ApiError } from '../../shared/api/http'

/** The message for a failed save: field errors go beside the fields; this is the rest. */
export function saveProblem(err: unknown, what: string): { fields: Record<string, string>; message: string | null } {
  const error = err instanceof ApiError ? err : new ApiError(0, { detail: 'Something went wrong. Try again.' })
  const fields = error.fieldErrors
  if (Object.keys(fields).length > 0) return { fields, message: null }
  return { fields, message: error.status === 409 ? `Someone else changed this ${what}. Close and open it again.` : error.message }
}
