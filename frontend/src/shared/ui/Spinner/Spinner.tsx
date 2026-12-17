import { cx } from '../../lib/cx'
import styles from './Spinner.module.css'

/**
 * The loader everywhere (owner, 17 Dec 2026): the Mostrar "m" mark, pulsing gently, in the text colour (navy in light mode,
 * cream in dark, white on a primary button). Lists keep their placeholder rows (Skeleton).
 */
export function Spinner({ size = 16, label, className }: { size?: number; label?: string; className?: string }) {
  return (
    <span className={cx(styles.spinner, className)} role={label ? 'status' : undefined} aria-label={label}>
      <span className={styles.mark} style={{ width: size, height: size }} aria-hidden="true" />
    </span>
  )
}
