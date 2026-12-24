import { NavLink } from 'react-router'
import { cx } from '../../lib/cx'
import styles from './Tabs.module.css'

/**
 * Design system §4 Tab links (task G.7): the look of Tabs for pages that have their own address, above the page title.
 * They are links, so back, a new browser tab and a sent address all work. On a phone they wrap: every page stays in sight.
 */
export function TabLinks({ label, links }: { label: string; links: Array<{ to: string; label: string }> }) {
  return (
    <nav aria-label={label} className={cx(styles.list, styles.links)}>
      {links.map((l) => (
        <NavLink key={l.to} to={l.to} className={({ isActive }) => cx(styles.trigger, styles.link, isActive && styles.current)}>
          {l.label}
        </NavLink>
      ))}
    </nav>
  )
}
