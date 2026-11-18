import { createBrowserRouter, type RouteObject } from 'react-router'
import { AppShell } from './shell/AppShell'
import type { RouteHandle } from './shell/TopBar'
import { ALL_NAV_ITEMS } from './nav'
import { ChangePasswordRoute, LoginRoute, SetupRoute, UiKitRoute } from './lazyPages'
import { AuthGate } from '../features/auth/AuthGate'
import { ComingSoonPage } from '../features/coming-soon/ComingSoonPage'
import { NotFoundPage } from '../features/coming-soon/NotFoundPage'
import { SetupGate } from '../features/setup/SetupGate'

// Every menu item gets a "Coming soon" page until its module is built.
const moduleRoutes: RouteObject[] = ALL_NAV_ITEMS.map((item) => {
  const handle: RouteHandle = item.path === '/' ? {} : { crumbs: [item.group, item.label] }
  return item.path === '/'
    ? { index: true, element: <ComingSoonPage item={item} />, handle }
    : { path: item.path.slice(1), element: <ComingSoonPage item={item} />, handle }
})

export const router = createBrowserRouter([
  {
    // Until first-time setup is done, every address leads to /setup; afterwards /setup leads home.
    element: <SetupGate />,
    children: [
      { path: '/setup', element: <SetupRoute /> },
      { path: '/login', element: <LoginRoute /> },
      { path: '/change-password', element: <ChangePasswordRoute /> },
      {
        // Everything else needs a signed-in user who has chosen their own password (task 0.5).
        element: <AuthGate />,
        children: [
          {
            path: '/',
            element: <AppShell />,
            children: [
              ...moduleRoutes,
              // Component showcase: not in the menu. Locked to Super Admin with the permissions engine (task 0.6).
              { path: 'ui', element: <UiKitRoute />, handle: { crumbs: ['Admin', 'UI kit'] } satisfies RouteHandle },
              { path: '*', element: <NotFoundPage />, handle: { crumbs: ['Not found'] } satisfies RouteHandle },
            ],
          },
        ],
      },
    ],
  },
])
