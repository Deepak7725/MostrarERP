import { useMemo, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
  type RowData,
} from '@tanstack/react-table'
import { cx } from '../../lib/cx'
import { Skeleton } from '../State/State'
import styles from './Table.module.css'

export interface Column<T> {
  id: string
  /** Header text. Also the label beside the value when rows become cards on phones. */
  header: string
  /** Value used for sorting, and shown when there is no `cell`. */
  value?: (row: T) => string | number | null | undefined
  /** Custom cell content (badge, link, buttons…). */
  cell?: (row: T) => ReactNode
  /** Numbers and actions align to the end. */
  align?: 'start' | 'end' | 'center'
  sortable?: boolean
  /** Shown as the card title on phones (usually the document number or name). */
  primary?: boolean
  /** Monospace (codes, document numbers). */
  mono?: boolean
}

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns })

export interface DataTableProps<T extends RowData> {
  columns: Column<T>[]
  data: T[]
  getRowId: (row: T) => string
  /** Accessible name for the table. */
  caption: string
  loading?: boolean
  /** Shown when there are no rows (use the State component). */
  empty?: ReactNode
  className?: string
}

/**
 * Design system §4 Table: mono uppercase header on --sunken, tabular numbers, row hover.
 * At 640px or narrower every row becomes a card with "Label …… value" lines.
 */
export function DataTable<T extends RowData>({ columns, data, getRowId, caption, loading = false, empty, className }: DataTableProps<T>) {
  const byId = useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns])

  const tableColumns = useMemo(() => {
    const helper = createColumnHelper<typeof features, T>()
    return helper.columns(
      columns.map((c) =>
        helper.accessor((row: T) => c.value?.(row) ?? '', {
          id: c.id,
          header: c.header,
          enableSorting: c.sortable ?? false,
          cell: (info) => (c.cell ? c.cell(info.row.original) : String(info.getValue() ?? '')),
        }),
      ),
    )
  }, [columns])

  const table = useTable({ features, columns: tableColumns, data, getRowId })
  const rows = table.getRowModel().rows
  const colCount = columns.length

  return (
    <div className={cx(styles.wrap, className)}>
      <table className={styles.table}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => {
                const col = byId.get(header.column.id)
                const sorted = header.column.getIsSorted()
                const canSort = header.column.getCanSort()
                return (
                  <th
                    key={header.id}
                    scope="col"
                    className={cx(col?.align === 'end' && styles.end, col?.align === 'center' && styles.center)}
                    aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                  >
                    {canSort ? (
                      <button type="button" className={styles.sortButton} onClick={header.column.getToggleSortingHandler()}>
                        {col?.header}
                        {sorted === 'asc' ? (
                          <ArrowUp size={12} aria-hidden="true" />
                        ) : sorted === 'desc' ? (
                          <ArrowDown size={12} aria-hidden="true" />
                        ) : (
                          <ArrowUpDown size={12} aria-hidden="true" className={styles.sortIdle} />
                        )}
                      </button>
                    ) : (
                      col?.header
                    )}
                  </th>
                )
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {loading &&
            Array.from({ length: 5 }, (_, i) => (
              <tr key={`skeleton-${i}`} className={styles.skeletonRow}>
                {columns.map((c) => (
                  <td key={c.id} data-label={c.header}>
                    <Skeleton width={c.align === 'end' ? '60%' : '80%'} />
                  </td>
                ))}
              </tr>
            ))}
          {!loading && rows.length === 0 && (
            <tr className={styles.emptyRow}>
              <td colSpan={colCount}>{empty}</td>
            </tr>
          )}
          {!loading &&
            rows.map((row) => (
              <tr key={row.id}>
                {row.getAllCells().map((cell) => {
                  const col = byId.get(cell.column.id)
                  return (
                    <td
                      key={cell.id}
                      data-label={col?.header}
                      className={cx(
                        col?.align === 'end' && styles.end,
                        col?.align === 'center' && styles.center,
                        col?.mono && styles.mono,
                        col?.primary && styles.primary,
                      )}
                    >
                      <table.FlexRender cell={cell} />
                    </td>
                  )
                })}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  )
}
