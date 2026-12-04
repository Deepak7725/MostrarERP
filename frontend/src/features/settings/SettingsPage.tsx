import { Navigate, NavLink, useParams } from 'react-router'
import { Bell, Building, Building2, FileText, Globe, Hash, History, ListChecks, Percent, ShieldCheck, Users, Workflow, type LucideIcon } from 'lucide-react'
import { Card, PageHeader, State } from '../../shared/ui'
import { cx } from '../../shared/lib/cx'
import { can, SCREENS, usePermissions } from '../auth/permissions'
import { AuditSection } from '../system/AuditSection'
import { NoAccessPage } from '../auth/ScreenGate'
import { BranchesSection } from './BranchesSection'
import { CompanySection } from './CompanySection'
import { ListsSection } from './ListsSection'
import { NotificationsSection } from './NotificationsSection'
import { NumberingSection } from './NumberingSection'
import { RolesSection } from './RolesSection'
import { TaxSection } from './TaxSection'
import { TemplatesSection } from './TemplatesSection'
import { UsersSection } from './UsersSection'
import { WebsiteSection } from './WebsiteSection'
import { WorkflowSection } from './WorkflowSection'
import styles from './Settings.module.css'

/** Settings sections (spec §2), in order. Each shows to people who may view its permission row. */
const SECTIONS: Array<{ slug: string; label: string; screen: string; icon: LucideIcon; task?: string }> = [
  { slug: 'company', label: 'Company', screen: SCREENS.settingsCompany, icon: Building },
  { slug: 'branches', label: 'Branches', screen: SCREENS.settingsCompany, icon: Building2 },
  { slug: 'users', label: 'Users', screen: SCREENS.settingsUsers, icon: Users },
  { slug: 'roles', label: 'Roles & permissions', screen: SCREENS.settingsUsers, icon: ShieldCheck },
  { slug: 'numbering', label: 'Numbering', screen: SCREENS.settingsNumbering, icon: Hash },
  { slug: 'tax', label: 'Tax', screen: SCREENS.settingsMasters, icon: Percent },
  { slug: 'lists', label: 'Lists', screen: SCREENS.settingsMasters, icon: ListChecks },
  { slug: 'workflow', label: 'Workflow', screen: SCREENS.settingsWorkflow, icon: Workflow },
  { slug: 'templates', label: 'Templates', screen: SCREENS.settingsWorkflow, icon: FileText },
  { slug: 'notifications', label: 'Notifications', screen: SCREENS.settingsWorkflow, icon: Bell },
  { slug: 'website', label: 'Website', screen: SCREENS.settingsCompany, icon: Globe },
  { slug: 'audit', label: 'Audit log', screen: SCREENS.auditLog, icon: History },
]

/**
 * Settings (task 0.7, decided 18 Nov 2026): a side list of sections on the left, the chosen section on the right.
 * On phones the list becomes a row of chips above the section.
 */
export function SettingsPage() {
  const { section } = useParams()
  const { data: permissions } = usePermissions()
  const visible = SECTIONS.filter((s) => can(permissions, s.screen))

  if (!permissions) return null
  if (visible.length === 0) return <NoAccessPage />
  if (!section) return <Navigate to={visible[0].slug} replace />
  const current = SECTIONS.find((s) => s.slug === section)

  return (
    <>
      <PageHeader title="Settings" description="Company, branches, users, numbering, tax, lists, workflow, templates, alerts, website and audit log." />
      <div className={styles.layout}>
        <nav aria-label="Settings sections" className={styles.sections}>
          {visible.map(({ slug, label, icon: Icon }) => (
            <NavLink key={slug} to={`/settings/${slug}`} className={({ isActive }) => cx(styles.section, isActive && styles.active)}>
              <Icon size={16} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className={styles.content}>
          {!current || !can(permissions, current.screen) ? (
            <NoAccessPage />
          ) : current.task ? (
            <Card>
              <State icon={<current.icon />} title={`${current.label} is coming`} description={`This section is built in task ${current.task} of the build plan.`} />
            </Card>
          ) : current.slug === 'company' ? (
            <CompanySection />
          ) : current.slug === 'users' ? (
            <UsersSection />
          ) : current.slug === 'roles' ? (
            <RolesSection />
          ) : current.slug === 'numbering' ? (
            <NumberingSection />
          ) : current.slug === 'tax' ? (
            <TaxSection />
          ) : current.slug === 'lists' ? (
            <ListsSection />
          ) : current.slug === 'workflow' ? (
            <WorkflowSection />
          ) : current.slug === 'templates' ? (
            <TemplatesSection />
          ) : current.slug === 'notifications' ? (
            <NotificationsSection />
          ) : current.slug === 'website' ? (
            <WebsiteSection />
          ) : current.slug === 'audit' ? (
            <AuditSection base="/api/audit" canExport={can(permissions, SCREENS.auditLog, 'export')} />
          ) : (
            <BranchesSection />
          )}
        </div>
      </div>
    </>
  )
}
