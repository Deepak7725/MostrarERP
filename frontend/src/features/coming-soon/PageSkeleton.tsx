import { Spinner } from '../../shared/ui'
import styles from './PageSkeleton.module.css'

/** Shown inside the shell while a page loads: the Mostrar mark, centred (owner, 17 Dec 2026; lists keep their placeholder rows). */
export function PageSkeleton() {
  return (
    <div aria-busy="true" className={styles.loading}>
      <Spinner size={48} label="Loading page" />
    </div>
  )
}
