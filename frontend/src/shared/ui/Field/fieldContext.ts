import { createContext, useContext } from 'react'

export interface FieldContextValue {
  id: string
  describedBy: string | undefined
  invalid: boolean
  required: boolean
}

export const FieldContext = createContext<FieldContextValue | null>(null)

/** Props a control inside <Field> should spread onto its input (id, aria-describedby, aria-invalid, required). */
export function useFieldControl(): Partial<{
  id: string
  'aria-describedby': string
  'aria-invalid': true
  required: boolean
}> {
  const f = useContext(FieldContext)
  if (!f) return {}
  return {
    id: f.id,
    'aria-describedby': f.describedBy,
    'aria-invalid': f.invalid ? true : undefined,
    required: f.required || undefined,
  }
}
