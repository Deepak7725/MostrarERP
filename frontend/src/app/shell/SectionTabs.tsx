import { useLocation } from 'react-router'
import { TabLinks } from '../../shared/ui'
import { usePermissions } from '../../features/auth/permissions'
import { tabsFor } from '../nav'
import { usePreloadLists } from '../preload'

/** The pages of a menu item as tabs above its lists (task G.7): Money in → Outstanding, Invoices, Receipts, Credit notes. */
export function SectionTabs() {
  usePreloadLists() // here because it is on every page of a signed-in person
  const { pathname } = useLocation()
  const { data: permissions } = usePermissions()
  const tabs = tabsFor(pathname, permissions)
  return tabs && <TabLinks label={tabs.label} links={tabs.pages.map((p) => ({ to: p.path, label: p.label }))} />
}
