import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { Lock, PowerOff } from 'lucide-react'
import { Button, Card, Skeleton, State } from '../../shared/ui'
import { canOpen, homePage, type NavPage } from '../../app/nav'
import { can, formAction, isSwitchedOff, usePermissions } from './permissions'

/** The way back to where the person lands; nothing for someone who may open no page at all. */
function HomeButton() {
  const { data: permissions } = usePermissions()
  const home = homePage(permissions)
  if (!home) return null
  return (
    <Button variant="primary" asChild>
      <Link to={home.path}>{home.path === '/' ? 'Go to the dashboard' : `Go to ${home.label}`}</Link>
    </Button>
  )
}

/** "You don't have access to this page" (decided 18 Nov 2026), with a way back. */
export function NoAccessPage() {
  const { data: permissions } = usePermissions()
  return (
    <Card>
      <State
        icon={<Lock />}
        title="You don't have access to this page"
        description={permissions?.isFullAccess ? 'This page is for the Mostrar ERP support team.' : 'Ask your Owner if you need it.'}
        action={<HomeButton />}
      />
    </Card>
  )
}

/** A module our team switched off for the company (System → Feature switches, task 0.12). */
export function ModuleOffPage() {
  return (
    <Card>
      <State
        icon={<PowerOff />}
        title="This module is switched off"
        description="It is not part of your plan yet. Ask the Mostrar ERP support team if you need it."
        action={<HomeButton />}
      />
    </Card>
  )
}

/**
 * Shows a page only to people allowed to view it (task 0.6), and an Add or Edit page only to people who may add or edit. Others get the "no access" page, even when they open
 * the address from a link. Someone without the dashboard (our Super Admin, a buyer) is sent from there to their own first page.
 * Hiding is not security: the API checks every call again.
 */
export function ScreenGate({ item, children }: { item: Pick<NavPage, 'path' | 'screens' | 'superAdminOnly'>; children: ReactNode }) {
  const { data: permissions, isLoadingError: isError, refetch } = usePermissions()
  const { pathname } = useLocation()

  if (isError) {
    return (
      <Card>
        <State
          kind="error"
          title="Could not load your permissions"
          description="The server could not be reached. Check that it is running."
          action={
            <Button variant="secondary" onClick={() => void refetch()}>
              Try again
            </Button>
          }
        />
      </Card>
    )
  }
  if (!permissions) {
    return (
      <Card>
        <Skeleton height="10rem" />
      </Card>
    )
  }
  const home = homePage(permissions)
  if (item.path === '/' && home && home.path !== '/') return <Navigate to={home.path} replace />
  const needed = formAction(pathname)
  if (canOpen(item, permissions) && (!needed || permissions.isFullAccess || (item.screens ?? []).some((s) => can(permissions, s, needed)))) return children
  return isSwitchedOff(permissions, item.screens) ? <ModuleOffPage /> : <NoAccessPage />
}
