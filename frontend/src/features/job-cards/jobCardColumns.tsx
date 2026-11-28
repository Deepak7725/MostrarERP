import { Link } from 'react-router'
import { Badge, type Column } from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import styles from '../quotations/Quotations.module.css'
import { JOB_CARD_BADGE, type JobCardListItem } from './jobCardsApi'

/** Columns of the job card tables: the Job cards list and the order's tab (which leaves out customer and order). */
export function jobCardColumns(statusName: (key: string) => string, withOrder: boolean): Column<JobCardListItem>[] {
  return [
    {
      id: 'number',
      header: 'Job card',
      primary: true,
      hideable: false,
      sortKey: 'number',
      cell: (j) => (
        <span className={styles.person}>
          <Link className={styles.link} to={`/job-cards/${j.id}`}>{j.title}</Link>
          <span className={styles.meta}>
            {j.number}
            {withOrder && ` · ${j.customerName} · ${j.orderNumber}`}
          </span>
        </span>
      ),
    },
    { id: 'status', header: 'Status', sortKey: 'status', cell: (j) => <Badge variant={JOB_CARD_BADGE[j.status]}>{statusName(j.status)}</Badge> },
    { id: 'targetDate', header: 'Target date', sortKey: 'targetDate', cell: (j) => <span className={styles.nowrap}>{formatDate(j.targetDate)}</span> },
  ]
}
