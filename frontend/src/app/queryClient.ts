import { QueryClient } from '@tanstack/react-query'
import { onStaleRecord } from '../shared/api/http'

/**
 * Lists of names and choices that two parts of one page ask for, one just after the other (task H.6): 10 seconds old is new enough.
 * A save still reads them again. Never money, customers' records or GST data here: options that carry tax rates, bank accounts or
 * suppliers stay out.
 */
const BRIEFLY_FRESH = [
  ['quotations', 'designs'],
  ['leads', 'options'], ['follow-ups', 'options'], ['customers', 'options'], ['orders', 'options'], ['job-cards', 'options'], ['settings', 'users', 'options'],
  ['invoices', 'statuses'], ['challans', 'statuses'], ['installations', 'statuses'],
]

/**
 * Server data goes through TanStack Query (CLAUDE.md front-end conventions). When the internet comes back, only a page that has
 * nothing to show is fetched again by itself: an open form is never touched (task F.48). After a save refused as out of date
 * everything on the page is read again, so opening the record again gives the new copy; open forms and boxes hold theirs.
 */
export function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false, refetchOnReconnect: (query) => query.state.data === undefined, retry: 1 } },
  })
  for (const queryKey of BRIEFLY_FRESH) client.setQueryDefaults(queryKey, { staleTime: 10_000 })
  // Only long enough for the bell and the dashboard to share one request: finished work must not stay under Needs attention.
  client.setQueryDefaults(['alerts'], { staleTime: 2_000 })
  onStaleRecord(() => void client.invalidateQueries())
  return client
}
