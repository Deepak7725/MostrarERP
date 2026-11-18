import { ChevronLeft, ChevronRight } from 'lucide-react'
import { formatNumber } from '../../lib/format'
import { Button } from '../Button/Button'
import { Field } from '../Field/Field'
import { Select } from '../Field/inputs'
import styles from './Pagination.module.css'

/** Design system §4 Pagination: "1–25 of 214", previous/next, page-size select. Pages are 1-based. */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizes = [25, 50, 100],
}: {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange?: (size: number) => void
  pageSizes?: number[]
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)

  return (
    <nav className={styles.pagination} aria-label="Pagination">
      <p className={styles.summary} aria-live="polite">
        {formatNumber(from)}–{formatNumber(to)} of {formatNumber(total)}
      </p>
      <div className={styles.controls}>
        {onPageSizeChange && (
          <Field label="Rows per page" hideLabel className={styles.size}>
            <Select value={pageSize} onChange={(e) => onPageSizeChange(Number(e.target.value))}>
              {pageSizes.map((s) => (
                <option key={s} value={s}>
                  {s} per page
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Button
          size="sm"
          iconOnly
          icon={<ChevronLeft />}
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        />
        <span className={styles.page}>
          Page {page} of {pageCount}
        </span>
        <Button
          size="sm"
          iconOnly
          icon={<ChevronRight />}
          aria-label="Next page"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        />
      </div>
    </nav>
  )
}
