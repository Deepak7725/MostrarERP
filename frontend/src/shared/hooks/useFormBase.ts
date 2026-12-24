import { useState } from 'react'
import { hasUnsavedWork } from '../lib/unsavedWork'

/**
 * The record an open form was filled from (task F.48). A newer one from the server replaces it only while nothing is typed;
 * otherwise the form stays, and Save sends the version it was opened with, so the server refuses instead of writing over the other change.
 */
export function useFormBase<T>(latest: T, id: unknown, dirty = hasUnsavedWork()): T {
  const [base, setBase] = useState({ id, value: latest })
  const next = !Object.is(base.id, id) || (latest !== base.value && (!dirty || base.value === undefined))
  if (next) setBase({ id, value: latest })
  return next ? latest : base.value
}
