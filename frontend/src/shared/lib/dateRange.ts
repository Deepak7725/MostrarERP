import { formatDate } from './format'

/** A date range as the API takes it: yyyy-MM-dd, or empty for no limit. */
export interface DateRangeValue {
  from: string
  to: string
}

/** Today in India as yyyy-MM-dd (the API's DateOnly format). */
export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)
}

/** The quick choices of the DateRange filter: whole calendar months. "Last 3 months" is this month and the two before it. */
export function quickRanges(today: string): (DateRangeValue & { label: string })[] {
  const [year, month] = today.split('-').map(Number)
  const day = (monthsOn: number, date: number) => new Date(Date.UTC(year, month - 1 + monthsOn, date)).toISOString().slice(0, 10)
  return [
    { label: 'This month', from: day(0, 1), to: day(1, 0) },
    { label: 'Last month', from: day(-1, 1), to: day(0, 0) },
    { label: 'Last 3 months', from: day(-2, 1), to: day(1, 0) },
    { label: 'All dates', from: '', to: '' },
  ]
}

/** The quick choice a range stands for. The first of this month up to today is "This month" too (the dashboard's links, Reports). */
export function quickLabel({ from, to }: DateRangeValue, today: string): string | undefined {
  const quick = quickRanges(today)
  return quick.find((q) => q.from === from && (q.to === to || (to === today && q === quick[0])))?.label
}

/** What the filter shows: "This month", "01-Dec-2026 to 05-Dec-2026", "From 01-Dec-2026" or "Up to 05-Dec-2026". */
export function rangeText(range: DateRangeValue, today: string): string {
  const { from, to } = range
  return quickLabel(range, today) ?? (from && to ? datesText(range) : from ? `From ${formatDate(from)}` : `Up to ${formatDate(to)}`)
}

export function datesText({ from, to }: DateRangeValue): string {
  return from === to ? formatDate(from) : `${formatDate(from)} to ${formatDate(to)}`
}

/** Why typed dates cannot be used yet, or undefined when they can. `bothNeeded`: a page that has no "All dates". */
export function rangeProblem({ from, to }: DateRangeValue, bothNeeded = false): string | undefined {
  // A date box sends "0002-12-01" while a year is being typed.
  if ([from, to].some((d) => d && d < '2000')) return 'Type the whole year, for example 2026.'
  if (bothNeeded && !(from && to)) return 'Choose both dates.'
  if (from && to && to < from) return '“To” is before “From”.'
  return undefined
}
