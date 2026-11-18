import type { InputHTMLAttributes, ReactNode, Ref } from 'react'
import { cx } from '../../lib/cx'
import styles from './Checkbox.module.css'

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  ref?: Ref<HTMLInputElement>
  /** The text beside the box; clicking it ticks the box too. */
  label: ReactNode
  /** Small grey line under the label. */
  hint?: ReactNode
}

/** A native tick box with its label (works with React Hook Form's register). Gold when ticked, gold focus ring. */
export function Checkbox({ label, hint, className, ref, ...rest }: CheckboxProps) {
  return (
    <label className={cx(styles.check, rest.disabled && styles.disabled, className)}>
      <input ref={ref} type="checkbox" className={styles.box} {...rest} />
      <span className={styles.text}>
        <span>{label}</span>
        {hint && <small className={styles.hint}>{hint}</small>}
      </span>
    </label>
  )
}
