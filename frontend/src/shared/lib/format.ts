// Shared formatting (CLAUDE.md: never format money or dates inline).

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 })
const inrWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const number = new Intl.NumberFormat('en-IN')

/** ₹1,21,422.00 (or ₹1,21,422 with whole: true). */
export function formatINR(value: number, options: { whole?: boolean } = {}): string {
  return (options.whole ? inrWhole : inr).format(value)
}

/** 1,21,422 (Indian grouping). */
export function formatNumber(value: number): string {
  return number.format(value)
}

/** Short money for chart axes: ₹0, ₹850, ₹12K, ₹4.1L (lakh), ₹2.5Cr (crore). */
export function formatINRShort(value: number): string {
  const abs = Math.abs(value)
  const short = (n: number, unit: string) => `₹${(value / n).toFixed(1).replace(/\.0$/, '')}${unit}`
  return abs >= 1e7 ? short(1e7, 'Cr') : abs >= 1e5 ? short(1e5, 'L') : abs >= 1e3 ? short(1e3, 'K') : `₹${Math.round(value)}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Nov 2026" for a date-only string ("2026-11-01"), as the server sends month starts. */
export function formatMonth(isoDate: string): string {
  const [year, month] = isoDate.split('-')
  return `${MONTHS[Number(month) - 1]} ${year}`
}

/** 17-Nov-2026, shown in India time (IST). Accepts a Date or an ISO string. */
export function formatDate(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'numeric',
    year: 'numeric',
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('day')}-${MONTHS[Number(get('month')) - 1]}-${get('year')}`
}

/** 17-Nov-2026 14:05, shown in India time (IST, 24-hour clock). */
export function formatDateTime(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
  return `${formatDate(d)} ${time}`
}

/** "3 days 4 hours", "2 hours 5 minutes" or "12 minutes": how long ago something started. */
export function formatDuration(fromIso: string, to: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((to.getTime() - new Date(fromIso).getTime()) / 60_000))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  if (days > 0) return `${unit(days, 'day')} ${unit(hours, 'hour')}`
  if (hours > 0) return `${unit(hours, 'hour')} ${unit(mins, 'minute')}`
  return unit(mins, 'minute')
}

/** File sizes as people read them: "820 KB", "2.4 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('en-IN', { maximumFractionDigits: 1 })} MB`
}
