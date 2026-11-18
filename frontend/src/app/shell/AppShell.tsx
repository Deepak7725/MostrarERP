import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { Drawer } from '../../shared/ui'
import { cx } from '../../shared/lib/cx'
import { useMediaQuery } from '../../shared/hooks/useMediaQuery'
import { SidebarNav } from './SidebarNav'
import { TopBar } from './TopBar'
import styles from './AppShell.module.css'

/**
 * Design system §3 app shell.
 * ≥1280px: sidebar open (268px). 901–1279px: starts as a 68px rail. ≤900px: hidden, opens as a drawer.
 */
export function AppShell() {
  const drawerMode = useMediaQuery('(max-width: 900px)')
  const compact = useMediaQuery('(max-width: 1279px)')
  const [collapsed, setCollapsed] = useState(compact)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [seen, setSeen] = useState({ compact, drawerMode })
  const location = useLocation()

  // Crossing a breakpoint resets the sidebar to that size's default and closes the drawer
  // (adjusted during render, as React recommends, instead of in an effect).
  if (seen.compact !== compact || seen.drawerMode !== drawerMode) {
    setSeen({ compact, drawerMode })
    setCollapsed(compact)
    setDrawerOpen(false)
  }

  const toggle = () => (drawerMode ? setDrawerOpen(true) : setCollapsed((c) => !c))

  return (
    <div className={cx(styles.shell, !drawerMode && collapsed && styles.collapsed, drawerMode && styles.drawerMode)}>
      <a href="#content" className={styles.skip}>
        Skip to content
      </a>

      {!drawerMode && (
        <aside className={styles.sidebar}>
          <SidebarNav rail={collapsed} />
        </aside>
      )}

      {drawerMode && (
        <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} title="Menu" side="left" width="var(--sidebar-width)" bare className={styles.navDrawer}>
          <SidebarNav onNavigate={() => setDrawerOpen(false)} />
        </Drawer>
      )}

      <div className={styles.column}>
        <TopBar drawerMode={drawerMode} collapsed={collapsed} onToggleSidebar={toggle} />
        <main id="content" tabIndex={-1} className={styles.main}>
          <div key={location.pathname} className={styles.page}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
