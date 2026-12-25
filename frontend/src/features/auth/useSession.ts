import { queryOptions, useQuery } from '@tanstack/react-query'
import { getSession, SESSION_KEY, type SessionUser } from './authApi'

/** The session query: SessionUser when signed in, null when not, undefined while the first check runs. */
export const useSessionQuery = () => useQuery(sessionQuery)

export const sessionQuery = queryOptions({
  queryKey: SESSION_KEY,
  queryFn: ({ signal }) => getSession(signal),
  staleTime: Infinity,
  retry: false,
})

/**
 * The signed-in user. Only for screens inside the signed-in area (the AuthGate guarantees a user there).
 * It throws elsewhere, so a mistake shows up at once instead of as a blank name.
 */
export function useSession(): SessionUser {
  const { data } = useSessionQuery()
  if (!data) throw new Error('useSession() is only for screens inside the signed-in area.')
  return data
}
