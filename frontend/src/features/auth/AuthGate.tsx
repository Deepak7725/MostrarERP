import { useEffect } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { onSessionEnded } from '../../shared/api/http'
import { Button, State, useToast } from '../../shared/ui'
import { SESSION_KEY, type SessionUser } from './authApi'
import { useSessionQuery } from './useSession'

/**
 * The signed-in area (task 0.5). Nobody signed in → the sign-in page (coming back here afterwards).
 * Signed in but the password must still be changed → the password page first (spec §2.3).
 * If the session ends while working (signed out elsewhere, 30 days passed…), it says so and goes to sign-in.
 */
export function AuthGate() {
  const location = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { data: user, isError, refetch } = useSessionQuery()

  useEffect(
    () =>
      onSessionEnded(() => {
        const wasSignedIn = queryClient.getQueryData<SessionUser | null>(SESSION_KEY)
        if (!wasSignedIn) return
        queryClient.clear()
        queryClient.setQueryData(SESSION_KEY, null)
        toast({ tone: 'info', title: 'Your session has ended', description: 'Please sign in again.' })
        navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true })
      }),
    [queryClient, toast, navigate, location.pathname, location.search],
  )

  if (isError) {
    return (
      <State
        kind="error"
        title="Could not check your sign-in"
        description="The server could not be reached. Check that it is running."
        action={
          <Button variant="secondary" onClick={() => void refetch()}>
            Try again
          </Button>
        }
      />
    )
  }
  if (user === undefined) return null // first check, usually a few milliseconds
  if (user === null) {
    const next = location.pathname === '/' ? '' : `?next=${encodeURIComponent(location.pathname + location.search)}`
    return <Navigate to={`/login${next}`} replace />
  }
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />
  return <Outlet />
}
