import { lazy, Suspense } from 'react'
import { PageSkeleton } from '../features/coming-soon/PageSkeleton'

// Pages loaded on demand, so their code stays out of the main bundle.
const UiKit = lazy(() => import('../features/ui-kit/UiKitPage').then((m) => ({ default: m.UiKitPage })))
const Setup = lazy(() => import('../features/setup/SetupPage').then((m) => ({ default: m.SetupPage })))
const Login = lazy(() => import('../features/auth/LoginPage').then((m) => ({ default: m.LoginPage })))
const ChangePassword = lazy(() => import('../features/auth/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })))

/** The component showcase; the shell stays visible while it loads. */
export function UiKitRoute() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UiKit />
    </Suspense>
  )
}

/** The sign-in page. */
export function LoginRoute() {
  return (
    <Suspense fallback={null}>
      <Login />
    </Suspense>
  )
}

/** Choose a new password (required at first sign-in). */
export function ChangePasswordRoute() {
  return (
    <Suspense fallback={null}>
      <ChangePassword />
    </Suspense>
  )
}

/** The first-time setup wizard (used once per install). */
export function SetupRoute() {
  return (
    <Suspense fallback={null}>
      <Setup />
    </Suspense>
  )
}
