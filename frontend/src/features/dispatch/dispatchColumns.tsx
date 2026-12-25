import { Link } from 'react-router'
import { Badge, type Column } from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import styles from '../../shared/ui/page.module.css'
import { CHALLAN_BADGE, INSTALLATION_BADGE, statusName, type ChallanListItem, type InstallationListItem, type StatusOption } from './dispatchApi'

// List columns shared by the Dispatch page and the order's Dispatch tab (task 5.1).

export const challanColumns = (statuses: StatusOption[] | undefined): Column<ChallanListItem>[] => [
  {
    id: 'number',
    header: 'Challan',
    primary: true,
    hideable: false,
    sortKey: 'number',
    cell: (c) => (
      <span className={styles.person}>
        <Link className={styles.link} to={`/dispatch/challans/${c.id}`}>{c.number}</Link>
        <span className={styles.meta}>{c.customerName}</span>
      </span>
    ),
  },
  { id: 'status', header: 'Status', sortKey: 'status', cell: (c) => <Badge variant={CHALLAN_BADGE[c.status]}>{statusName(statuses, c.status)}</Badge> },
  { id: 'order', header: 'Order', cell: (c) => <Link className={styles.link} to={`/orders/${c.orderId}`}>{c.orderNumber}</Link> },
  { id: 'challanDate', header: 'Date', phone: 'plain', sortKey: 'challanDate', cell: (c) => <span className={styles.nowrap}>{formatDate(c.challanDate)}</span> },
  { id: 'boxes', header: 'Boxes', align: 'end', cell: (c) => c.boxes },
  { id: 'transport', header: 'Transport', phone: 'plain', cell: (c) => [c.transporter, c.vehicleNumber].filter(Boolean).join(' · ') || '—' },
]

export const installationColumns = (statuses: StatusOption[] | undefined): Column<InstallationListItem>[] => [
  {
    id: 'plannedDate',
    header: 'Planned',
    primary: true,
    hideable: false,
    sortKey: 'plannedDate',
    cell: (i) => (
      <span className={styles.person}>
        <Link className={styles.link} to={`/dispatch/installations/${i.id}`}>{formatDate(i.plannedDate)}</Link>
        <span className={styles.meta}>{i.customerName}</span>
      </span>
    ),
  },
  { id: 'status', header: 'Status', sortKey: 'status', cell: (i) => <Badge variant={INSTALLATION_BADGE[i.status]}>{statusName(statuses, i.status)}</Badge> },
  { id: 'order', header: 'Order', cell: (i) => <Link className={styles.link} to={`/orders/${i.orderId}`}>{i.orderNumber}</Link> },
  { id: 'site', header: 'Site', phone: 'plain', cell: (i) => i.site ?? '—' },
  { id: 'doneOn', header: 'Done', sortKey: 'doneOn', cell: (i) => (i.doneOn ? `${formatDate(i.doneOn)}${i.doneBy ? ` · ${i.doneBy}` : ''}` : '—') },
]
