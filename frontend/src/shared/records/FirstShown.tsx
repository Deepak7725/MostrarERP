import { Link } from 'react-router'
import styles from '../ui/page.module.css'

/** Under a list inside a record (it has no pages): says so when there are more than it shows, with a link to the full list. */
export function FirstShown({ data, to }: { data: { items: unknown[]; total: number } | undefined; to: string }) {
  if (!data || data.total <= data.items.length) return null
  return <p className={styles.meta}>First {data.items.length} of {data.total} shown. <Link className={styles.link} to={to}>Open the full list</Link></p>
}
