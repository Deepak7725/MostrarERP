import type { CSSProperties, ReactNode } from 'react'
import { CircleExclamationPoint, Inbox } from 'lucide-react'
import { cx } from '../../lib/cx'
import styles from './State.module.css'

export type StateKind = 'empty' | 'error'

/**
 * Design system §4 State: empty and error states with an icon, title, one-line description and an optional action.
 * For loading, use <Skeleton> shapes (no whole-page spinners).
 */
export function State({
  kind = 'empty',
  icon,
  title,
  description,
  action,
  className,
}: {
  kind?: StateKind
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  const Fallback = kind === 'error' ? CircleExclamationPoint : Inbox
  return (
    <div className={cx(styles.state, styles[kind], className)} role={kind === 'error' ? 'alert' : undefined}>
      <span className={styles.icon} aria-hidden="true">
        {icon ?? <Fallback />}
      </span>
      <p className={styles.title}>{title}</p>
      {description && <p className={styles.description}>{description}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  )
}

/** Grey placeholder shape shown while content loads. */
export function Skeleton({ width = '100%', height = '0.9em', radius, className }: { width?: string; height?: string; radius?: string; className?: string }) {
  const style: CSSProperties = { width, height, borderRadius: radius }
  return <span className={cx(styles.skeleton, className)} style={style} aria-hidden="true" />
}
