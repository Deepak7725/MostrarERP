import { createBrowserRouter, type RouteObject } from 'react-router'
import { AppShell } from './shell/AppShell'
import type { RouteHandle } from './shell/TopBar'
import { ALL_NAV_ITEMS } from './nav'
import { ChangePasswordRoute, LoginRoute, SetupRoute, UiKitRoute } from './lazyPages'
import { AuthGate } from '../features/auth/AuthGate'
import { ScreenGate } from '../features/auth/ScreenGate'
import { ComingSoonPage } from '../features/coming-soon/ComingSoonPage'
import { NotFoundPage } from '../features/coming-soon/NotFoundPage'
import { SetupGate } from '../features/setup/SetupGate'

// Every menu item gets a "Coming soon" page until its module is built. Each page sits behind its permission
// (task 0.6): people without View see "You don't have access to this page".
const moduleRoutes: RouteObject[] = ALL_NAV_ITEMS.map((item) => {
  const handle: RouteHandle = item.path === '/' ? {} : { crumbs: [item.group, item.label] }
  const element = (
    <ScreenGate item={item}>
      <ComingSoonPage item={item} />
    </ScreenGate>
  )
  return item.path === '/' ? { index: true, element, handle } : { path: item.path.slice(1), element, handle }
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
              // Component showcase: not in the menu, Super Admin only (decided 18 Nov 2026).
              {
                path: 'ui',
                element: (
                  <ScreenGate item={{ path: '/ui', superAdminOnly: true }}>
                    <UiKitRoute />
                  </ScreenGate>
                ),
                handle: { crumbs: ['Admin', 'UI kit'] } satisfies RouteHandle,
              },
              { path: '*', element: <NotFoundPage />, handle: { crumbs: ['Not found'] } satisfies RouteHandle },
            ],
          },
        ],
      },
    ],
  },
])
