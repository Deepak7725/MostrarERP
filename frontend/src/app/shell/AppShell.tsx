import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useMatches } from 'react-router'
import { Drawer } from '../../shared/ui'
import { cx } from '../../shared/lib/cx'
import { useMediaQuery } from '../../shared/hooks/useMediaQuery'
import { setPageTitle } from '../../shared/lib/pageTitle'
import { preloadLink } from '../preload'
import { SectionTabs } from './SectionTabs'
import { SidebarNav } from './SidebarNav'
import { TopBar, type RouteHandle } from './TopBar'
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
  // Each address starts its page afresh, except a page that only moved to its own new address (task F.27: a new shop design
  // after its first save), sent with `state: { samePage: true }`.
  const [page, setPage] = useState({ pathname: location.pathname, key: location.key })
  if (page.pathname !== location.pathname) {
    setPage({ pathname: location.pathname, key: (location.state as { samePage?: boolean } | null)?.samePage ? page.key : location.key })
  }

  // The route names the tab at once ("Orders"); a page with breadcrumbs then says it more exactly (their effect runs after this one).
  const crumbs = (useMatches().at(-1)?.handle as RouteHandle | undefined)?.crumbs ?? ['Dashboard']
  const routeTitle = crumbs.slice(crumbs.length > 1 ? 1 : 0).reverse().join(' · ')
  useLayoutEffect(() => setPageTitle(routeTitle), [routeTitle, page.key])

  // A new page: the focus goes to it, so a screen reader and Tab start there. A field the page focused itself keeps it.
  const main = useRef<HTMLElement>(null)
  const pageBox = useRef<HTMLDivElement>(null)
  const shown = useRef(page.key)
  useEffect(() => {
    if (shown.current === page.key) return
    shown.current = page.key
    if (!pageBox.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true })
  }, [page.key])

  // Crossing a breakpoint resets the sidebar to that size's default and closes the drawer
  // (adjusted during render, as React recommends, instead of in an effect).
  if (seen.compact !== compact || seen.drawerMode !== drawerMode) {
    setSeen({ compact, drawerMode })
    setCollapsed(compact)
    setDrawerOpen(false)
  }

  const toggle = () => (drawerMode ? setDrawerOpen(true) : setCollapsed((c) => !c))

  return (
    <div onPointerOver={preloadLink} onFocus={preloadLink} className={cx(styles.shell, !drawerMode && collapsed && styles.collapsed, drawerMode && styles.drawerMode)}>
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
        <main ref={main} id="content" tabIndex={-1} className={styles.main}>
          <SectionTabs />
          <div key={page.key} ref={pageBox} className={styles.page}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
