import { useEffect, useRef, type ReactNode, type SyntheticEvent } from 'react'
import { ChevronDown } from 'lucide-react'
import styles from '../SiteDesigns.module.css'

/** The last jump made: a line drawn anew (Undo, a refused change, another tab) must not scroll the page to an old tap again. */
let jumped: number | undefined

/**
 * Task F.28 (owner, 23 Dec 2026): one base, tray group or prop row on the Props tab as one short line; a tap opens its boxes
 * and closes the one that was open. A tap on the same thing in 3D does the same and scrolls to it.
 */
export function ItemLine({ title, detail, open, jump, onToggle, onEdit, action, problem, children }: {
  title: string
  detail: ReactNode
  open: boolean
  jump?: number
  onToggle: () => void
  /** A box or button of the line was used while only its mistake holds it open; undefined = it is the open one. */
  onEdit?: () => void
  /** The bin, always in reach. */
  action: ReactNode
  problem?: string | null
  children: ReactNode
}) {
  const line = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (!jump || jump === jumped) return
    jumped = jump
    line.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [jump])
  const used = ({ target }: SyntheticEvent) => {
    if (!onEdit) return
    onEdit()
    // Another line above may close now: keep what is being used on the screen.
    requestAnimationFrame(() => (target as Element).scrollIntoView?.({ block: 'nearest' }))
  }
  return (
    <li ref={line} className={`${styles.unitRow} ${styles.itemLine}`} data-open={open || undefined}>
      <div className={styles.itemTop}>
        <button type="button" className={styles.itemHead} aria-expanded={open} onClick={onToggle}>
          <ChevronDown className={styles.moreIcon} aria-hidden="true" />
          <span>
            <strong>{title}</strong> <span className={styles.meta}>{detail}</span>
          </span>
        </button>
        {action}
      </div>
      {open && <div className={styles.itemBoxes} onChange={used} onClick={used}>{children}</div>}
      {problem && <p className={styles.rowError}>{problem}</p>}
    </li>
  )
}
