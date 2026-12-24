import { QueryClient } from '@tanstack/react-query'
import { onStaleRecord } from '../shared/api/http'

/**
 * Server data goes through TanStack Query (CLAUDE.md front-end conventions). When the internet comes back, only a page that has
 * nothing to show is fetched again by itself: an open form is never touched (task F.48). After a save refused as out of date
 * everything on the page is read again, so opening the record again gives the new copy; open forms and boxes hold theirs.
 */
export function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false, refetchOnReconnect: (query) => query.state.data === undefined, retry: 1 } },
  })
  onStaleRecord(() => void client.invalidateQueries())
  return client
}
