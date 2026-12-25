import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { CalendarClock, ChevronRight, CircleCheck, Clock, Coins, FileClock, Hourglass, PackageCheck, PackageMinus, PencilRuler, PhoneCall, ReceiptText, Scale, Truck } from 'lucide-react'
import { BarChart, Button, Card, CardBody, CardHeader, PageHeader, Skeleton, State } from '../../shared/ui'
import { cx } from '../../shared/lib/cx'
import { formatDate, formatINRShort, formatMonth, formatNumber } from '../../shared/lib/format'
import { ALERTS_KEY, getAlerts } from '../../app/shell/alertsApi'
import { attention, LATE, type Topic } from './attention'
import { DASHBOARD_KEY, getDashboard, type Dashboard, type Slice } from './dashboardApi'
import { dashboardTiles, money, type Tile } from './dashboardTiles'
import styles from './Dashboard.module.css'

/** Lines of Needs attention before "Show all": about one phone screen. */
const FIRST = 8

const ICONS: Record<Topic, ReactNode> = {
  delivery: <Truck />, job: <Hourglass />, overdue: <Clock />, followUp: <PhoneCall />, approval: <FileClock />, expiring: <CalendarClock />,
  design: <PencilRuler />, send: <PackageCheck />, bill: <ReceiptText />, advance: <Coins />, pay: <Scale />, stock: <PackageMinus />,
}

function NeedsAttention({ data }: { data: Dashboard }) {
  const alerts = useQuery({ queryKey: ALERTS_KEY, queryFn: ({ signal }) => getAlerts(signal), refetchInterval: 60_000 })
  const [all, setAll] = useState(false)
  const lines = attention(data, alerts.data?.items ?? [])
  return (
    <Card className={styles.card} aria-label="Needs attention">
      <CardHeader className={styles.head} title="Needs attention" />
      {alerts.isPending ? (
        <div className={styles.wait} aria-busy="true"><Skeleton height="8rem" /></div>
      ) : lines.length > 0 ? (
        <ul className={styles.todo}>
          {(all ? lines : lines.slice(0, FIRST)).map((l) => (
            <li key={l.key}>
              <Link to={l.to} className={styles.todoLink}>
                <span className={cx(styles.icon, LATE.includes(l.topic) && styles.late)} aria-hidden="true">{ICONS[l.topic]}</span>
                <span className={styles.words}>
                  <span className={styles.what}>{l.title}</span>
                  {l.detail && <><span className="sr-only">: </span><span className={styles.detail}>{l.detail}</span></>}
                </span>
                <ChevronRight className={styles.go} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : !alerts.isLoadingError && (
        <p className={styles.calm}><CircleCheck aria-hidden="true" /> Nothing needs you right now.</p>
      )}
      {alerts.isLoadingError && (
        <p className={styles.calm}>Could not load your alerts. <Button size="sm" variant="secondary" onClick={() => void alerts.refetch()}>Try again</Button></p>
      )}
      {lines.length > FIRST && !alerts.isPending && (
        <div className={styles.more}><Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${lines.length}`}</Button></div>
      )}
    </Card>
  )
}

/** One area of the business: its figures as rows, each opening the list it counts. */
function Area({ title, tiles }: { title: string; tiles: Tile[] }) {
  if (tiles.length === 0) return null
  return (
    <Card className={cx(styles.card, styles.area)} aria-label={title}>
      <CardHeader className={styles.head} title={title} />
      <ul className={styles.figures}>
        {tiles.map((t) => (
          <li key={t.key}>
            <Link to={t.to} className={cx(styles.figure, t.quiet && styles.quiet)}>
              <span className={styles.words}>
                <span className={styles.label}>{t.label}</span>
                {t.footnote && !t.quiet && <span className={styles.detail}>{t.footnote}</span>}
              </span>
              <span className={cx(styles.value, t.tone === 'bad' && styles.bad, t.tone === 'warn' && styles.warn)}>{t.value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** A breakdown list: name, bar (the longest is the biggest number) and number. What has nothing in it is left out, so is an empty card. */
function Breakdown({ title, description, slices, show }: { title: string; description: string; slices: Slice[]; show: (s: Slice) => string }) {
  const measure = (s: Slice) => (s.value > 0 ? s.value : s.count)
  const filled = slices.filter((s) => s.count > 0)
  if (filled.length === 0) return null
  const max = Math.max(1, ...filled.map(measure))
  return (
    <Card className={styles.card} aria-label={title}>
      <CardHeader className={styles.head} title={title} description={description} />
      <CardBody className={styles.body}>
        <ul className={styles.rows}>
          {filled.map((s) => (
            <li key={s.key} className={styles.row}>
              <span className={styles.rowName}>{s.name}</span>
              <span className={styles.bar} aria-hidden="true">
                <span className={styles.barFill} style={{ width: `${(measure(s) / max) * 100}%` }} />
              </span>
              <span className={styles.rowValue}>{show(s)}</span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  )
}

/**
 * The dashboard (tasks 4.4 and H.9, spec §11, design §5.5): what needs doing first, then one card per area with its figures, then
 * Sales by month and the breakdowns. Each part shows only when the person can open the list behind it, and opens that list already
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
        <div className={styles.page} aria-busy="true">
          <Skeleton height="18rem" radius="var(--radius-lg)" />
          <div className={styles.areas}>
            {[0, 1, 2].map((i) => <Skeleton key={i} className={styles.area} height="16rem" radius="var(--radius-lg)" />)}
          </div>
        </div>
      </>
    )
  }

  const tiles = dashboardTiles(data)
  const areas = [
    tiles.sales.length > 0 && <Area key="sales" title="Sales" tiles={tiles.sales} />,
    tiles.production.length + tiles.stock.length > 0 && (
      <div key="make" className={styles.stack}>
        <Area title="Production" tiles={tiles.production} />
        <Area title="Stock" tiles={tiles.stock} />
      </div>
    ),
    tiles.money.length > 0 && <Area key="money" title="Money" tiles={tiles.money} />,
  ].filter(Boolean)
  const details = [
    data.sales?.byMonth.some((m) => m.value !== 0) && (
      <Card key="chart" className={cx(styles.card, styles.chart)} aria-label="Sales by month">
        <CardHeader className={styles.head} title="Sales by month" description="Raised invoices before GST, last 6 months." />
        <CardBody className={styles.body}>
          <BarChart
            label="Sales by month"
            height={176}
            data={data.sales.byMonth.map((m) => ({ label: formatMonth(m.month).slice(0, 3), value: m.value }))}
            format={formatINRShort}
          />
        </CardBody>
      </Card>
    ),
    data.quotes && <Breakdown key="pipeline" title="Pipeline" description="Open quotations by status, with GST." slices={data.quotes.pipeline} show={(s) => `${formatNumber(s.count)} · ${money(s.value)}`} />,
    data.leads && <Breakdown key="sources" title="New leads by source" description="Leads added this month." slices={data.leads.newBySource} show={(s) => formatNumber(s.count)} />,
    data.orders && <Breakdown key="orders" title="Orders by status" description="Orders still going." slices={data.orders.byStatus} show={(s) => formatNumber(s.count)} />,
    data.production && <Breakdown key="board" title="Production board" description="Columns with jobs in them." slices={data.production.columns} show={(s) => formatNumber(s.count)} />,
  ].filter(Boolean)

  return (
    <>
      <PageHeader title="Dashboard" description={`What needs doing today, ${formatDate(`${data.today}T12:00:00+05:30`)}.`} />
      <div className={styles.page}>
        <NeedsAttention data={data} />
        {areas.length > 0 && <div className={styles.areas}>{areas}</div>}
        {details.length > 0 && <div className={styles.details}>{details}</div>}
      </div>
    </>
  )
}
