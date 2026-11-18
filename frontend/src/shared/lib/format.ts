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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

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
