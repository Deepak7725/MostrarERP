import { useId, type ReactNode } from 'react'
import { CircleExclamationPoint } from 'lucide-react'
import { cx } from '../../lib/cx'
import { FieldContext } from './fieldContext'
import styles from './Field.module.css'

export interface FieldProps {
  label: string
  required?: boolean
  hint?: ReactNode
  /** Error text (from validation or the server's ProblemDetails). */
  error?: ReactNode
  /** Hide the label visually (still read by screen readers). */
  hideLabel?: boolean
  className?: string
  children: ReactNode
}

/**
 * Design system §4 Field: label (+ red asterisk when required) → control → hint → error.
 * The control (Input, Textarea, Select, NumberInput, MoneyInput) picks up id and aria wiring automatically.
 */
export function Field({ label, required = false, hint, error, hideLabel = false, className, children }: FieldProps) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error), required }}>
      <div className={cx(styles.field, className)}>
        <label htmlFor={id} className={cx(styles.label, hideLabel && 'sr-only')}>
          {label}
          {required && (
            <span className={styles.required} aria-hidden="true">
              *
            </span>
          )}
        </label>
        {children}
        {hint && (
          <p id={hintId} className={styles.hint}>
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} className={styles.error}>
            <CircleExclamationPoint size={14} aria-hidden="true" />
            {error}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  )
}
