import { useState, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { ChevronDown, Eye, EyeOff } from 'lucide-react'
import { cx } from '../../lib/cx'
import { useFieldControl } from './fieldContext'
import styles from './Field.module.css'

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  ref?: Ref<HTMLInputElement>
  /** Icon or text inside the start of the box (for example a search icon). */
  startAdornment?: ReactNode
}

/** Text input, 40px, gold focus ring. Use inside <Field>. */
export function Input({ className, startAdornment, ref, ...rest }: InputProps) {
  const control = useFieldControl()
  const input = <input ref={ref} className={cx(styles.control, startAdornment != null && styles.withStart, className)} {...control} {...rest} />
  if (!startAdornment) return input
  return (
    <div className={styles.adorned}>
      <span className={styles.start} aria-hidden="true">
        {startAdornment}
      </span>
      {input}
    </div>
  )
}

/**
 * Password input with an eye button that shows or hides what was typed (handy on phones).
 * Pass autoComplete="current-password" or "new-password" so password managers fill it correctly.
 */
export function PasswordInput({ className, ref, ...rest }: Omit<InputProps, 'type' | 'startAdornment'>) {
  const control = useFieldControl()
  const [shown, setShown] = useState(false)
  return (
    <div className={styles.adorned}>
      <input
        ref={ref}
        type={shown ? 'text' : 'password'}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cx(styles.control, styles.withEnd, className)}
        {...control}
        {...rest}
      />
      <button
        type="button"
        className={styles.reveal}
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        onClick={() => setShown((s) => !s)}
      >
        {shown ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
      </button>
    </div>
  )
}

/** Number input: right-aligned, tabular figures, number keypad on phones. */
export function NumberInput({ className, ...rest }: InputProps) {
  return <Input inputMode="decimal" className={cx(styles.number, className)} {...rest} />
}

/** Money input with a ₹ prefix, right-aligned. The value is a plain number string; format on display only. */
export function MoneyInput({ className, ...rest }: InputProps) {
  return <Input inputMode="decimal" startAdornment="₹" className={cx(styles.number, className)} {...rest} />
}

/** Multi-line text. */
export function Textarea({
  className,
  ref,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  const control = useFieldControl()
  return <textarea ref={ref} className={cx(styles.control, styles.textarea, className)} {...control} {...rest} />
}

/** Native select (works best on phones), styled like the other inputs. `className` sizes the whole box, arrow included. */
export function Select({
  className,
  children,
  ref,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) {
  const control = useFieldControl()
  return (
    <div className={cx(styles.selectWrap, className)}>
      <select ref={ref} className={cx(styles.control, styles.select)} {...control} {...rest}>
        {children}
      </select>
      <ChevronDown className={styles.chevron} size={16} aria-hidden="true" />
    </div>
  )
}
