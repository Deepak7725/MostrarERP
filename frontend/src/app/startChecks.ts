import type { QueryClient } from '@tanstack/react-query'
import { sessionQuery } from '../features/auth/useSession'
import { setupStateQuery } from '../features/setup/setupApi'

/**
 * Asks "is setup done?" and "who is signed in?" together at the start instead of one after the other (task H.6). SetupGate and
 * AuthGate still decide, each on its own answer. The customer's 3D link asks neither.
 */
export function startChecks(client: QueryClient, pathname: string) {
  if (pathname.startsWith('/view/')) return
  void client.prefetchQuery(setupStateQuery)
  if (pathname !== '/setup') void client.prefetchQuery(sessionQuery)
}
