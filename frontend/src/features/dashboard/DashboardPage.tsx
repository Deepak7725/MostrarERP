import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { BarChart, Button, Card, CardBody, CardHeader, PageHeader, Skeleton, StatCard, State } from '../../shared/ui'
import { cx } from '../../shared/lib/cx'
import { formatDate, formatDateTime, formatINRShort, formatMonth, formatNumber } from '../../shared/lib/format'
import { ALERTS_KEY, getAlerts } from '../../app/shell/alertsApi'
import { DASHBOARD_KEY, getDashboard, type Slice } from './dashboardApi'
import { dashboardTiles, money, type Tile } from './dashboardTiles'
import styles from './Dashboard.module.css'

function TileRow({ title, tiles }: { title: string; tiles: Tile[] }) {
  if (tiles.length === 0) return null
  return (
    <section className={styles.section} aria-labelledby={`dash-${title}`}>
      <h2 id={`dash-${title}`} className={styles.heading}>{title}</h2>
      <div className={styles.stats}>
        {tiles.map((t) => (
          <Link key={t.key} to={t.to} className={styles.link}>
            <StatCard icon={t.icon} label={t.label} value={t.value} footnote={t.footnote} tone={t.tone} />
          </Link>
        ))}
      </div>
    </section>
  )
}

/** A breakdown list: name, number and a bar (the longest bar is the biggest number). */
function Breakdown({ title, description, slices, show }: { title: string; description: string; slices: Slice[]; show: (s: Slice) => string }) {
  const measure = (s: Slice) => (s.value > 0 ? s.value : s.count)
  const max = Math.max(1, ...slices.map(measure))
  return (
    <Card>
      <CardHeader title={title} description={description} />
      <CardBody>
        {slices.length === 0 ? (
          <p className={styles.muted}>Nothing yet.</p>
        ) : (
          <ul className={styles.rows}>
            {slices.map((s) => (
              <li key={s.key} className={styles.row}>
                <span className={styles.rowName}>{s.name}</span>
                <span className={styles.rowValue}>{show(s)}</span>
                <span className={styles.bar} aria-hidden="true">
                  <span className={styles.barFill} style={{ width: `${(measure(s) / max) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}

function NeedsAttention() {
  const alerts = useQuery({ queryKey: ALERTS_KEY, queryFn: ({ signal }) => getAlerts(signal), refetchInterval: 60_000 })
  const items = (alerts.data?.items ?? []).slice(0, 8)
  return (
    <Card>
      <CardHeader title="Needs attention" description="Your open alerts, newest first." />
      <CardBody>
        {alerts.isLoadingError ? (
          <p className={styles.muted}>Could not load alerts.</p>
        ) : alerts.isPending ? (
          <Skeleton height="6rem" />
        ) : items.length === 0 ? (
          <p className={styles.muted}>Nothing needs you right now.</p>
        ) : (
          <ul className={styles.alerts}>
            {items.map((a) => (
              <li key={a.id} className={cx(!a.isRead && styles.unread)}>
                <Link to={a.path} className={styles.alert}>
                  <span className={styles.alertText}>{a.text}</span>
                  <span className={styles.alertWhen}>{formatDateTime(a.createdAtUtc)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}

/**
 * The dashboard (task 4.4, spec §11, design §5.5): stat cards for Sales, Production and Money, then Sales by month and Needs
 * attention, then breakdowns. Each card shows only when the person can open the list behind it, and opens that list already
 * filtered; the numbers are in the person's data scope, so a Salesperson sees their own.
 */
export function DashboardPage() {
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({ queryKey: DASHBOARD_KEY, queryFn: ({ signal }) => getDashboard(signal) })

  if (isError) {
    return (
      <>
        <PageHeader title="Dashboard" description="What needs doing today." />
        <Card>
          <State kind="error" title="Could not load the dashboard." action={<Button variant="secondary" onClick={() => void refetch()}>Try again</Button>} />
        </Card>
      </>
    )
  }

  if (isPending) {
    return (
      <>
        <PageHeader title="Dashboard" description="What needs doing today." />
        <div className={styles.stats} aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height="6.5rem" radius="var(--radius-lg)" />
          ))}
        </div>
      </>
    )
  }

  const tiles = dashboardTiles(data)
  const breakdowns = [
    data.leads && <Breakdown key="sources" title="New leads by source" description="Leads added this month." slices={data.leads.newBySource} show={(s) => formatNumber(s.count)} />,
    data.quotes && <Breakdown key="pipeline" title="Pipeline" description="Open quotations by status, with GST." slices={data.quotes.pipeline} show={(s) => `${formatNumber(s.count)} · ${money(s.value)}`} />,
    data.orders && <Breakdown key="orders" title="Orders by status" description="Orders still going." slices={data.orders.byStatus} show={(s) => formatNumber(s.count)} />,
    data.production && <Breakdown key="board" title="Production board" description="Jobs in each column." slices={data.production.columns} show={(s) => formatNumber(s.count)} />,
  ].filter(Boolean)

  return (
    <>
      <PageHeader title="Dashboard" description={`What needs doing today, ${formatDate(`${data.today}T12:00:00+05:30`)}.`} />
      <TileRow title="Sales" tiles={tiles.sales} />
      <TileRow title="Production" tiles={tiles.production} />
      <TileRow title="Money" tiles={tiles.money} />
      <div className={styles.columns}>
        {data.sales && (
          <Card>
            <CardHeader title="Sales by month" description="Raised invoices before GST, last 6 months." />
            <CardBody>
              <BarChart
                label="Sales by month"
                data={data.sales.byMonth.map((m) => ({ label: formatMonth(m.month).slice(0, 3), value: m.value }))}
                format={formatINRShort}
              />
            </CardBody>
          </Card>
        )}
        <NeedsAttention />
      </div>
      {breakdowns.length > 0 && <div className={styles.breakdowns}>{breakdowns}</div>}
    </>
  )
}
