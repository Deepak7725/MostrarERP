/** How many filters differ from the list's own start (the number on the phone's Filters button). A date range is one; the search box shows itself. */
export function filtersOn<F extends object>(filters: F, defaults: F): number {
  const on = (Object.keys(defaults) as (keyof F & string)[]).filter((k) => k !== 'search' && filters[k] !== defaults[k])
  return on.length - (on.includes('from' as keyof F & string) && on.includes('to' as keyof F & string) ? 1 : 0)
}
