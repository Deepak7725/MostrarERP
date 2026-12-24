import { Link } from 'react-router'
import { SCREENS, usePermission } from '../auth/permissions'
import styles from '../quotations/Quotations.module.css'

/**
 * A message that names "Settings → Company" or "Settings → Tax", with that name as a link (task F.48). It opens in a new tab, so the
 * box and what was typed stay. People who may not change that page read "Ask your Owner" instead.
 */
export function SettingsText({ text }: { text: string }) {
  const company = usePermission(SCREENS.settingsCompany, 'edit')
  const masters = usePermission(SCREENS.settingsMasters, 'edit')
  const name = /Settings → (Company|Tax)/.exec(text)?.[0]
  if (!name) return text
  if (!(name.endsWith('Tax') ? masters : company)) return `${text} Ask your Owner.`
  const [before, after] = text.split(name)
  return <>{before}<Link className={styles.link} to={name.endsWith('Tax') ? '/settings/tax' : '/settings/company'} target="_blank" rel="noopener">{name}</Link>{after}</>
}
