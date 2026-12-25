import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '../../lib/cx'
import styles from './RecordHeader.module.css'

export interface RecordFact {
  label: string
  /** Money through `formatINR`, dates through `formatDate`; a small Badge after it for Late or Low. */
  value: ReactNode
}

type Fact = RecordFact | false

/**
 * Design system §5.2 (task H.8): the heading of every record page. Who or what the record is about, large; under it the number, the
 * status and at most three key facts. It stays under the top bar while the page scrolls; on phones the buttons scroll away.
 * `actions` holds secondary buttons only: the one primary button is in the Next step line.
 */
export function RecordHeader({ title, number, badge, facts = [], actions }: {
  /** Customer, supplier, material or product name; never the number. */
  title: string
  number?: string
  badge?: ReactNode
  facts?: [Fact?, Fact?, Fact?]
  actions?: ReactNode
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [cut, setCut] = useState(false)
  const [full, setFull] = useState(false)
  useLayoutEffect(() => {
    const h1 = heading.current
    if (!h1 || full) return
    const check = () => setCut(h1.scrollHeight > h1.clientHeight + 4) // a few px: Marcellus reaches a little out of its line
    check()
    const watch = new ResizeObserver(check)
    watch.observe(h1)
    return () => watch.disconnect()
  }, [title, full])
  const shown = facts.filter((f): f is RecordFact => Boolean(f))
  return (
    <header className={styles.header}>
      <div className={styles.text}>
        <h1 ref={heading} className={cx(styles.title, !full && styles.short)} title={cut ? title : undefined}>{title}</h1>
        <div className={styles.meta}>
          {(number || badge || cut || full) && (
            <div className={styles.id}>
              {number && <span className={styles.number}>{number}</span>}
              {badge}
              {(cut || full) && (
                <button type="button" className={styles.more} aria-expanded={full} onClick={() => setFull(!full)}>{full ? 'Shorter name' : 'Full name'}</button>
              )}
            </div>
          )}
          {shown.length > 0 && (
            <dl className={styles.facts}>
              {shown.map((f) => (
                <div key={f.label} className={styles.fact}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  )
}
