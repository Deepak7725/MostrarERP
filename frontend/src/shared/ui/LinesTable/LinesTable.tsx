import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'
import styles from './LinesTable.module.css'

/** A header, or `{ header, num: true }` for a column of numbers. An empty value leaves the column out. */
export type LineColumn = string | { header: string; num?: boolean } | false | null | undefined

/**
 * Design system §4 Lines table: the lines of a document, shown or typed. The page draws its own rows (`<tr>` with `LineCell`s);
 * for a list of records use DataTable. At 640px or narrower each line becomes a card.
 */
export function LinesTable({ caption, columns, children }: { caption: string; columns: LineColumn[]; children: ReactNode }) {
  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => {
              if (!c) return null
              const { header, num = false } = typeof c === 'string' ? { header: c } : c
              return <th key={header} scope="col" className={cx(num && styles.num)}>{header}</th>
            })}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

/**
 * One cell of a line. `label`: its word on phones. `num`: money and quantities, right-aligned. `wide`: the whole row on phones.
 * `total`: what the line comes to, stronger on phones.
 */
export function LineCell({ label, num = false, wide = false, total = false, children }: { label?: string; num?: boolean; wide?: boolean; total?: boolean; children?: ReactNode }) {
  return <td data-label={label} className={cx(num && styles.num, wide && styles.wide, total && styles.total) || undefined}>{children}</td>
}
