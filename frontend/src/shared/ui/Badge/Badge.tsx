import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'
import styles from './Badge.module.css'

export type BadgeVariant = 'ok' | 'warn' | 'bad' | 'neutral' | 'accent' | 'gold'

/** Design system §4 Badge. A status is always a word, never colour alone (§5.4 mapping). */
export function Badge({
  variant = 'neutral',
  dot = false,
  icon,
  children,
  className,
}: {
  variant?: BadgeVariant
  dot?: boolean
  icon?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cx(styles.badge, styles[variant], className)}>
      {dot && <span className={styles.dot} aria-hidden="true" />}
      {icon && <span className={styles.icon}>{icon}</span>}
      {children}
    </span>
  )
}
