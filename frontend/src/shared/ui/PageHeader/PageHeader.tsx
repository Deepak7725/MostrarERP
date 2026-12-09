import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'
import styles from './PageHeader.module.css'

/**
 * Design system §4 Page header: Marcellus title, one-line description, actions on the right (wrap under on phones).
 * `sticky` (detail pages): the title, status and main buttons stay under the top bar while the page scrolls.
 * `compact` (full-screen editors): from 900 px a smaller title with the description on the same line and less room around it.
 */
export function PageHeader({ title, description, actions, sticky = false, compact = false }: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  sticky?: boolean
  compact?: boolean
}) {
  return (
    <header className={cx(styles.header, sticky && styles.sticky, compact && styles.compact)}>
      <div className={styles.text}>
        <h1 className={styles.title}>{title}</h1>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  )
}
