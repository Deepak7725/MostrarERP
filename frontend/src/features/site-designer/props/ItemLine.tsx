import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import styles from '../SiteDesigns.module.css'

/**
 * Task F.28 (owner, 23 Dec 2026): one base, tray group or prop row on the Props tab as one short line; a tap opens its boxes
 * and closes the one that was open. A tap on the same thing in 3D does the same and scrolls to it.
 */
export function ItemLine({ title, detail, open, jump, onToggle, action, problem, children }: {
  title: string
  detail: ReactNode
  open: boolean
  jump?: number
  onToggle: () => void
  /** The bin, always in reach. */
  action: ReactNode
  problem?: string | null
  children: ReactNode
}) {
  const line = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (jump) line.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [jump])
  return (
    <li ref={line} className={`${styles.unitRow} ${styles.itemLine}`} data-open={open || undefined}>
      <button type="button" className={styles.itemHead} aria-expanded={open} onClick={onToggle}>
        <ChevronDown className={styles.moreIcon} aria-hidden="true" />
        <span>
          <strong>{title}</strong> <span className={styles.meta}>{detail}</span>
        </span>
      </button>
      <span className={styles.wallActions}>{action}</span>
      {open && children}
      {problem && <p className={styles.rowError}>{problem}</p>}
    </li>
  )
}
