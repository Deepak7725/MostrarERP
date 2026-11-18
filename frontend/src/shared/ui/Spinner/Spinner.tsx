import { LoaderCircle } from 'lucide-react'
import { cx } from '../../lib/cx'
import styles from './Spinner.module.css'

/** Small inline spinner (inside buttons and fields). Whole pages use skeletons instead (State). */
export function Spinner({ size = 16, label, className }: { size?: number; label?: string; className?: string }) {
  return (
    <span className={cx(styles.spinner, className)} role={label ? 'status' : undefined} aria-label={label}>
      <LoaderCircle size={size} aria-hidden="true" />
    </span>
  )
}
