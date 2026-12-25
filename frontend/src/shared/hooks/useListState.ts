import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchPause } from './useSearchPause'

/**
 * The state of a standard list page (design §5.1, spec §0 "Lists"): search, filters, sort, page, page size and the
 * columns hidden with the Columns chooser. Decided 19 Nov 2026: no saved filters; the last search, filters, sort,
 * page size and columns are remembered **on this device** (browser storage) per list. The page always starts at 1.
 */
export interface ListState<F extends Record<string, string | boolean>> {
  search: string
  filters: F
  sort: string
  page: number
  pageSize: number
  hidden: string[]
}

export interface ListDefaults<F extends Record<string, string | boolean>> {
  filters: F
  sort: string
  pageSize?: number
  /** Columns hidden until the person shows them. */
  hidden?: string[]
}

const PAGE_SIZES = [10, 25, 50, 100]
const STORAGE_PREFIX = 'mostrar.list.'

export function useListState<F extends Record<string, string | boolean>>(key: string, defaults: ListDefaults<F>) {
  const [state, setState] = useState<ListState<F>>(() => fromLink(restore(key, defaults), defaults, window.location.search))

  // The list goes to page 1 with the new search, not while typing: that would ask for page 1 of the old one.
  const searchFor = useSearchPause(state.search)
  const [asked, setAsked] = useState(searchFor)
  if (asked !== searchFor) {
    setAsked(searchFor)
    setState((s) => ({ ...s, page: 1 }))
  }

  useEffect(() => {
    try {
      const { search, filters, sort, pageSize, hidden } = state
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify({ search, filters, sort, pageSize, hidden }))
    } catch {
      /* storage blocked (private window): the list still works, it just forgets */
    }
  }, [key, state])

  /** Any change other than the page goes back to page 1. */
  const update = useCallback((patch: Partial<ListState<F>>) => setState((s) => ({ ...s, ...patch, page: patch.page ?? 1 })), [])

  const isFiltered = useMemo(
    () => state.search.trim() !== '' || Object.entries(state.filters).some(([k, v]) => v !== defaults.filters[k]),
    // defaults are a constant per list
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.search, state.filters],
  )

  return {
    ...state,
    /** The search to send: `search` after a pause in typing (task H.6). The box shows `search`. */
    searchFor,
    isFiltered,
    setSearch: (search: string) => setState((s) => ({ ...s, search })),
    setFilters: (patch: Partial<F>) => setState((s) => ({ ...s, filters: { ...s.filters, ...patch }, page: 1 })),
    setSort: (sort: string) => update({ sort }),
    setPage: (page: number) => update({ page }),
    setPageSize: (pageSize: number) => update({ pageSize }),
    setHidden: (hidden: string[]) => setState((s) => ({ ...s, hidden })),
    /** Clears the search and filters (sort, page size and columns stay). */
    clear: () => update({ search: '', filters: defaults.filters }),
  }
}

/** Reads the saved state, keeping only values that still fit this list (filters renamed later are dropped). */
export function restore<F extends Record<string, string | boolean>>(key: string, defaults: ListDefaults<F>): ListState<F> {
  const start: ListState<F> = {
    search: '',
    filters: defaults.filters,
    sort: defaults.sort,
    page: 1,
    pageSize: defaults.pageSize ?? 25,
    hidden: defaults.hidden ?? [],
  }
  let saved: Record<string, unknown> | null = null
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key)
    saved = raw ? (JSON.parse(raw) as Record<string, unknown>) : null
  } catch {
    return start
  }
  if (!saved || typeof saved !== 'object') return start

  const filters = { ...defaults.filters }
  const savedFilters = (saved.filters ?? {}) as Record<string, unknown>
  for (const name of Object.keys(filters) as (keyof F)[]) {
    const value = savedFilters[name as string]
    if (typeof value === typeof defaults.filters[name]) filters[name] = value as F[keyof F]
  }
  return {
    ...start,
    filters,
    search: typeof saved.search === 'string' ? saved.search : '',
    sort: typeof saved.sort === 'string' && saved.sort ? saved.sort : defaults.sort,
    pageSize: typeof saved.pageSize === 'number' && PAGE_SIZES.includes(saved.pageSize) ? saved.pageSize : start.pageSize,
    hidden: Array.isArray(saved.hidden) ? saved.hidden.filter((h): h is string => typeof h === 'string') : start.hidden,
  }
}

/**
 * A link with filters in its address (the dashboard's cards, task 4.4: "/orders?due=late") opens the list with just those
 * filters; filters not named go back to their defaults. "?search=REC/0001" finds one record, and without it there is no search.
 * Unknown names are ignored.
 */
export function fromLink<F extends Record<string, string | boolean>>(state: ListState<F>, defaults: ListDefaults<F>, search: string): ListState<F> {
  const params = new URLSearchParams(search)
  const names = (Object.keys(defaults.filters) as (keyof F & string)[]).filter((name) => params.has(name))
  if (names.length === 0 && !params.has('search')) return state
  const filters = { ...defaults.filters }
  for (const name of names) {
    const value = params.get(name) ?? ''
    filters[name] = (typeof defaults.filters[name] === 'boolean' ? value === 'true' : value) as F[keyof F & string]
  }
  return { ...state, search: params.get('search') ?? '', filters, page: 1 }
}
