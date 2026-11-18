import type { ReactNode } from 'react'
import { CircleCheck, CircleExclamationPoint, Info, TriangleExclamationPoint } from 'lucide-react'
import { cx } from '../../lib/cx'
import styles from './Notice.module.css'

export type NoticeTone = 'info' | 'warn' | 'bad' | 'ok'

const ICONS = { info: Info, warn: TriangleExclamationPoint, bad: CircleExclamationPoint, ok: CircleCheck }

/** Design system §4 Notice: inline box with an icon, e.g. "Unpublished website changes", "Advance not received". */
export function Notice({
  tone = 'info',
  title,
  children,
  action,
  className,
}: {
  tone?: NoticeTone
  title?: string
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  const Icon = ICONS[tone]
  return (
    <div className={cx(styles.notice, styles[tone], className)} role={tone === 'bad' ? 'alert' : 'status'}>
      <Icon className={styles.icon} size={18} aria-hidden="true" />
      <div className={styles.text}>
        {title && <p className={styles.title}>{title}</p>}
        {children && <div className={styles.body}>{children}</div>}
      </div>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  )
}
