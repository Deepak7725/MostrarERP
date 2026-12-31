import { Navigate, NavLink, useParams } from 'react-router'
import { Bug, History, Info, ToggleRight, Users, type LucideIcon } from 'lucide-react'
import { PageHeader } from '../../shared/ui'
import { cx } from '../../shared/lib/cx'
import { NoAccessPage } from '../auth/ScreenGate'
import { usePermissions } from '../auth/permissions'
import { AuditSection } from './AuditSection'
import { ErrorsSection } from './ErrorsSection'
import { InfoSection } from './InfoSection'
import { SwitchesSection } from './SwitchesSection'
import { UserLimitSection } from './UserLimitSection'
import styles from '../settings/Settings.module.css'

/** System sections (spec §1, task 0.12), in order. */
const SECTIONS: Array<{ slug: string; label: string; icon: LucideIcon }> = [
  { slug: 'audit', label: 'Audit log', icon: History },
  { slug: 'errors', label: 'Errors', icon: Bug },
  { slug: 'switches', label: 'Feature switches', icon: ToggleRight },
  { slug: 'user-limit', label: 'User limit', icon: Users },
  { slug: 'info', label: 'Info', icon: Info },
]

/**
 * System (task 0.12): our team's pages, Super Admin only. Same layout as Settings: a side list of sections, chips on
 * phones. The API refuses everyone else (it checks every call again).
 */
export function SystemPage() {
  const { section } = useParams()
  const { data: permissions } = usePermissions()

  if (!permissions) return null
  if (!permissions.isSuperAdmin) return <NoAccessPage />
  if (!section) return <Navigate to={SECTIONS[0].slug} replace />
  const current = SECTIONS.find((s) => s.slug === section)
  if (!current) return <Navigate to="/system/audit" replace />

  return (
    <>
      <PageHeader title="System" description="For the Mostrar ERP support team: audit log, errors, feature switches, user limit and system info." />
      <div className={styles.layout}>
        <nav aria-label="System sections" className={styles.sections}>
          {SECTIONS.map(({ slug, label, icon: Icon }) => (
            <NavLink key={slug} to={`/system/${slug}`} className={({ isActive }) => cx(styles.section, isActive && styles.active)}>
              <Icon size={16} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className={styles.content}>
          {current.slug === 'audit' ? <AuditSection /> : current.slug === 'errors' ? <ErrorsSection /> : current.slug === 'switches' ? <SwitchesSection /> : current.slug === 'user-limit' ? <UserLimitSection /> : <InfoSection />}
        </div>
      </div>
    </>
  )
}
