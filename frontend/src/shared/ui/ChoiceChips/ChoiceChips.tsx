import type { ReactNode } from 'react'
import { RadioGroup } from 'radix-ui'
import { cx } from '../../lib/cx'
import styles from './ChoiceChips.module.css'

export interface ChoiceChip<T extends string> {
  value: T
  label: string
  icon?: ReactNode
}

/**
 * Design system §4 Choice chips: pick one of a few short options with one tap (a radio group drawn as chips).
 * For 2–5 options; longer lists use a Select. Arrow keys move between chips.
 */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  'aria-label': ariaLabel,
  className,
  size = 'md',
}: {
  options: ChoiceChip<T>[]
  value: T
  onChange: (value: T) => void
  'aria-label': string
  className?: string
  /** sm: beside other small buttons (a toolbar). */
  size?: 'sm' | 'md'
}) {
  return (
    <RadioGroup.Root
      className={cx(styles.group, size === 'sm' && styles.sm, className)}
      value={value}
      onValueChange={(v) => onChange(v as T)}
      aria-label={ariaLabel}
      orientation="horizontal"
    >
      {options.map((o) => (
        <RadioGroup.Item key={o.value} value={o.value} className={styles.chip}>
          {o.icon && <span className={styles.icon} aria-hidden="true">{o.icon}</span>}
          {o.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}
