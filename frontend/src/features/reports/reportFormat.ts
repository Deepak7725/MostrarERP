import { formatDate, formatINR, formatMonth, formatNumber } from '../../shared/lib/format'
import type { ReportFormat, ReportValue } from './reportsApi'

/** One cell as shown on screen (dates dd-MMM-yyyy, money in ₹, a missing value as a dash). */
export function formatCell(value: ReportValue, format: ReportFormat): string {
  if (value === null || value === '') return '—'
  switch (format) {
    case 'money':
      return formatINR(Number(value))
    case 'number':
      return formatNumber(Number(value))
    case 'percent':
      return `${formatNumber(Number(value))}%`
    case 'date':
      return formatDate(`${String(value)}T00:00:00+05:30`)
    case 'month':
      return formatMonth(String(value))
    default:
      return String(value)
  }
}
