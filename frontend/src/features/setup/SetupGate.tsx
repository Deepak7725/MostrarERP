import { useQuery } from '@tanstack/react-query'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { Navigate, Outlet, useLocation } from 'react-router'
import { setupStateQuery } from './setupApi'

/**
 * Sends everyone to the setup wizard until first-time setup is done (brief §7.4 step 1),
 * and away from it afterwards. If the API cannot be reached, the app shows normally (the top bar says so).
 */
export function SetupGate() {
  const location = useLocation()
  const { data: state } = useQuery(setupStateQuery)

  if (state === undefined) return <PageSkeleton full />

  const onSetup = location.pathname === '/setup'
  if (state === 'required' && !onSetup) return <Navigate to="/setup" replace />
  if (state === 'done' && onSetup) return <Navigate to="/" replace />
  return <Outlet />
}
