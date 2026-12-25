import { Spinner } from '../../shared/ui'
import { cx } from '../../shared/lib/cx'
import styles from './PageSkeleton.module.css'

/** Shown inside the shell while a page loads: the Mostrar mark, centred (owner, 17 Dec 2026; lists keep their placeholder rows). `full`: before there is a shell. */
export function PageSkeleton({ full = false }: { full?: boolean }) {
  return (
    <div aria-busy="true" className={cx(styles.loading, full && styles.full)}>
      <Spinner size={48} label={full ? 'Starting Mostrar ERP' : 'Loading page'} />
    </div>
  )
}
