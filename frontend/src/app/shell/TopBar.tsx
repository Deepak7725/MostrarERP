import { Fragment, useState } from 'react'
import { Link, useMatches, useNavigate } from 'react-router'
import { DropdownMenu } from 'radix-ui'
import { useQueryClient } from '@tanstack/react-query'
import { Building, ChevronRight, KeyRound, LogOut, Menu, PanelLeft, PanelLeftClose } from 'lucide-react'
import { Button, Dialog, ThemeToggle } from '../../shared/ui'
import { cx } from '../../shared/lib/cx'
import { hasUnsavedWork, letUnsavedWorkGo } from '../../shared/lib/unsavedWork'
import { useApiHealth } from '../../shared/hooks/useApiHealth'
import { initials, roleLabel, SESSION_KEY, signOut } from '../../features/auth/authApi'
import { useSession } from '../../features/auth/useSession'
import { Bell } from './Bell'
import { GlobalSearch } from './GlobalSearch'
import styles from './TopBar.module.css'

export interface RouteHandle {
  /** Breadcrumb trail after "Dashboard", e.g. ['Sales', 'Quotations']. */
  crumbs?: string[]
}

const HEALTH_TEXT = { checking: 'Connecting', ok: 'Connected', down: 'Reconnecting' } as const

/**
 * Design system §3 top bar. The search box works (task 1.1) and so does the bell (task 1.11); branch switching is look-only until its task;
 * the connection dot uses the real /health check; the avatar menu shows the signed-in user (task 0.5).
 */
export function TopBar({
  drawerMode,
  collapsed,
  onToggleSidebar,
}: {
  drawerMode: boolean
  collapsed: boolean
  onToggleSidebar: () => void
}) {
  const health = useApiHealth()
  const user = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const place = user.branchName ?? user.companyName ?? 'All companies'
  const matches = useMatches()
  const handle = matches[matches.length - 1]?.handle as RouteHandle | undefined
  const crumbs = handle?.crumbs ?? []

  const [askLeave, setAskLeave] = useState(false) // task F.27: unsaved changes on the page
  const leave = async () => {
    try {
      await signOut()
    } catch {
      // Signed out on this device anyway: the cookies are cleared or already gone.
    }
    letUnsavedWorkGo()
    queryClient.clear()
    queryClient.setQueryData(SESSION_KEY, null)
    navigate('/login', { replace: true })
  }

  return (
    <header className={styles.topbar}>
      <div className={styles.left}>
        {drawerMode ? (
          <Button variant="ghost" iconOnly icon={<Menu />} aria-label="Open menu" onClick={onToggleSidebar} />
        ) : (
          <Button
            variant="ghost"
            iconOnly
            icon={collapsed ? <PanelLeft /> : <PanelLeftClose />}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            onClick={onToggleSidebar}
          />
        )}
        <nav aria-label="Breadcrumb" className={styles.crumbs}>
          <ol>
            <li>{crumbs.length === 0 ? <span aria-current="page">Dashboard</span> : <Link to="/">Dashboard</Link>}</li>
            {crumbs.map((c, i) => (
              <Fragment key={c}>
                <li aria-hidden="true" className={styles.sep}>
                  <ChevronRight size={14} />
                </li>
                <li>{i === crumbs.length - 1 ? <span aria-current="page">{c}</span> : <span>{c}</span>}</li>
              </Fragment>
            ))}
          </ol>
        </nav>
      </div>

      <div className={styles.right}>
        <GlobalSearch />
        <span className={styles.branch} title="Your branch">
          <Building size={16} aria-hidden="true" />
          {place}
        </span>
        <Bell />
        <span className={cx(styles.health, styles[health])} role="status" title={`API: ${HEALTH_TEXT[health]}`}>
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.healthText}>{HEALTH_TEXT[health]}</span>
        </span>
        <ThemeToggle />
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className={styles.avatar} aria-label={`Account menu for ${user.fullName}`}>
            {initials(user.fullName)}
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className={styles.menu} align="end" sideOffset={8}>
              <div className={styles.menuUser}>
                <p className={styles.menuName}>{user.fullName}</p>
                <p className={styles.menuMeta}>
                  {roleLabel(user)} · {place}
                </p>
              </div>
              <DropdownMenu.Separator className={styles.menuSep} />
              <DropdownMenu.Item className={styles.menuItem} onSelect={() => navigate('/change-password')}>
                <KeyRound size={16} aria-hidden="true" />
                Change password
              </DropdownMenu.Item>
              <DropdownMenu.Item className={styles.menuItem} onSelect={() => (hasUnsavedWork() ? setAskLeave(true) : void leave())}>
                <LogOut size={16} aria-hidden="true" />
                Sign out
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      {askLeave && (
        <Dialog open onOpenChange={setAskLeave} title="Sign out without saving?" description="Your changes on this page will be lost."
          footer={<><Button variant="ghost" onClick={() => setAskLeave(false)}>Stay on this page</Button><Button variant="danger" onClick={() => void leave()}>Sign out without saving</Button></>} />
      )}
    </header>
  )
}
