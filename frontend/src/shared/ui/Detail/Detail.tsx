import { Fragment, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Check, ChevronRight } from 'lucide-react'
import { cx } from '../../lib/cx'
import { setPageTitle } from '../../lib/pageTitle'
import styles from './Detail.module.css'

export interface Crumb {
  label: string
  /** Page to go back to; the last crumb (this page) has none. */
  to?: string
}

/** Design §5.2: breadcrumbs above the page header of a detail page ("Sales › Quotations › QT/0012"). They also name the browser tab. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  const title = items.map((c) => c.label).reverse().join(' · ')
  useEffect(() => setPageTitle(title), [title])
  return (
    <nav aria-label="Breadcrumb" className={styles.crumbs}>
      <ol>
        {items.map((c, i) => (
          <li key={`${c.label}-${i}`}>
            {i > 0 && <ChevronRight size={14} aria-hidden="true" className={styles.crumbSep} />}
            {c.to && i < items.length - 1 ? (
              <Link to={c.to}>{c.label}</Link>
            ) : (
              <span aria-current={i === items.length - 1 ? 'page' : undefined}>{c.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

/**
 * Design §4 Status steps: horizontal steps with dots (Quotation → Order → Production → Dispatch → Invoice → Paid).
 * Steps before `current` are done; `stopped` marks the current step red (Cancelled, Lost). Scrolls sideways on phones, starting at the current step.
 */
export function StatusSteps({ steps, current, stopped = false, label = 'Progress' }: { steps: string[]; current: number; stopped?: boolean; label?: string }) {
  const row = useRef<HTMLOListElement>(null)
  useLayoutEffect(() => {
    const ol = row.current
    const step = ol?.querySelector<HTMLElement>('[aria-current="step"]')
    if (ol && step) ol.scrollLeft = step.offsetLeft - (ol.clientWidth - step.offsetWidth) / 2
  }, [current])
  return (
    <ol ref={row} className={styles.steps} aria-label={label}>
      {steps.map((step, i) => {
        // The last step reached is the end of the road (Converted, Closed, Delivered…), so it is done, not in progress.
        const finished = !stopped && current === steps.length - 1
        const state = i < current || (finished && i === current) ? 'done' : i === current ? (stopped ? 'stopped' : 'current') : 'todo'
        return (
          <Fragment key={step}>
            {i > 0 && <li aria-hidden="true" className={cx(styles.stepLine, i <= current && styles.stepLineDone)} />}
            <li className={cx(styles.step, styles[state])} aria-current={i === current ? 'step' : undefined}>
              <span className={styles.dot} aria-hidden="true">
                {state === 'done' && <Check size={12} />}
              </span>
              <span className={styles.stepLabel}>{step}</span>
              <span className="sr-only">{state === 'done' ? ' (done)' : state === 'todo' ? ' (not yet)' : ''}</span>
            </li>
          </Fragment>
        )
      })}
    </ol>
  )
}

/**
 * Design §5.2 body: main tabs on the left, summary card on the right; on tablets and phones one column with the work first and the
 * summary below it (changed 23 Dec 2026: the drawing or lines were a full screen down).
 */
export function DetailLayout({ main, aside }: { main: ReactNode; aside: ReactNode }) {
  return (
    <div className={styles.layout}>
      <div className={styles.main}>{main}</div>
      <aside className={styles.aside}>{aside}</aside>
    </div>
  )
}

export interface KeyValue {
  label: string
  value: ReactNode
  /** Codes and document numbers. */
  mono?: boolean
}

/** Key–value rows of a summary card (design §5.8 "Product details"): label left in --ink-2, value right. */
export function KeyValueList({ rows }: { rows: KeyValue[] }) {
  return (
    <dl className={styles.kv}>
      {rows.map((r) => (
        <div key={r.label} className={styles.kvRow}>
          <dt>{r.label}</dt>
          <dd className={cx(r.mono && styles.mono)}>{r.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  )
}
