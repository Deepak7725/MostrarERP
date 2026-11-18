import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from '../../lib/cx'
import styles from './Card.module.css'

/** Design system §4 Card: surface, 1px line, 14px radius, small shadow. */
export function Card({ className, children, ...rest }: HTMLAttributes<HTMLElement>) {
  return (
    <section className={cx(styles.card, className)} {...rest}>
      {children}
    </section>
  )
}

/** Card header: title left, actions right (Users & Roles reference pattern). */
export function CardHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header className={cx(styles.header, className)}>
      <div className={styles.headerText}>
        <h2 className={styles.title}>{title}</h2>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  )
}

export function CardBody({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx(styles.body, className)} {...rest}>
      {children}
    </div>
  )
}

export type StatTone = 'default' | 'warn' | 'bad' | 'neutral'

/** Stat card: 44px round icon tile, label, big Marcellus number (Dashboard reference pattern). */
export function StatCard({
  icon,
  label,
  value,
  tone = 'default',
  footnote,
}: {
  icon: ReactNode
  label: string
  value: ReactNode
  tone?: StatTone
  footnote?: ReactNode
}) {
  return (
    <section className={cx(styles.card, styles.stat)}>
      <span className={cx(styles.tile, styles[`tile_${tone}`])} aria-hidden="true">
        {icon}
      </span>
      <div className={styles.statText}>
        <p className={styles.statLabel}>{label}</p>
        <p className={styles.statValue}>{value}</p>
        {footnote && <p className={styles.statFootnote}>{footnote}</p>}
      </div>
    </section>
  )
}
