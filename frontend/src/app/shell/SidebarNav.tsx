import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { cx } from '../../shared/lib/cx'
import logoCream from '../../assets/brand/logo-cream.svg'
import markCream from '../../assets/brand/mark-cream.png'
import { canOpen, isUnder, NAV } from '../nav'
import { usePermissions } from '../../features/auth/permissions'
import styles from './SidebarNav.module.css'

/**
 * Brand + grouped menu on the dark navy panel (design system §3).
 * `rail` shows icons only. The active item gets a raised pill that slides between items and a 3px gold bar.
 * Only items with a page the user may view are listed (task 0.6), and each opens the first of those (task G.7); the Super Admin sees System only.
 */
export function SidebarNav({ rail = false, onNavigate }: { rail?: boolean; onNavigate?: () => void }) {
  const listRef = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const { data: permissions } = usePermissions()
  const [pill, setPill] = useState<{ top: number; height: number } | null>(null)

  useLayoutEffect(() => {
    const list = listRef.current
    const active = list?.querySelector<HTMLElement>('a[aria-current="page"]')
    setPill(active ? { top: active.offsetTop, height: active.offsetHeight } : null)
  }, [location.pathname, rail, permissions])

  return (
    <div className={cx(styles.sidebar, rail && styles.rail)}>
      <div className={styles.brand}>
        {rail ? (
          <span className={styles.ring}>
            <img src={markCream} alt="Mostrar ERP" className={styles.mark} />
          </span>
        ) : (
          <>
            <img src={logoCream} alt="Mostrar" className={styles.logo} />
            <span className={styles.brandTag}>ERP</span>
          </>
        )}
      </div>

      <nav className={styles.nav} aria-label="Main">
        <div className={styles.list} ref={listRef}>
          {pill && <span className={styles.pill} style={{ transform: `translateY(${pill.top}px)`, height: pill.height }} aria-hidden="true" />}
          {NAV.map((group) => {
            const items = group.items.flatMap((i) => {
              const first = i.pages.find((p) => canOpen(p, permissions))
              return first ? [{ ...i, path: first.path, active: i.pages.some((p) => isUnder(p, location.pathname)) }] : []
            })
            if (items.length === 0) return null
            return (
              <div key={group.label} className={styles.group}>
                <p className={styles.groupLabel}>{group.label}</p>
                <ul className={styles.items}>
                  {items.map(({ path, label, icon: Icon, active }) => (
                    <li key={label}>
                      <Link
                        to={path}
                        aria-current={active ? 'page' : undefined}
                        className={cx(styles.item, active && styles.active)}
                        title={rail ? label : undefined}
                        onClick={onNavigate}
                      >
                        <Icon className={styles.icon} size={18} aria-hidden="true" />
                        <span className={styles.label}>{label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
