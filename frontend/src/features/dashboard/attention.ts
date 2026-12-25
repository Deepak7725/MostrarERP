import type { AlertItem } from '../../app/shell/alertsApi'
import { count } from '../../shared/lib/count'
import type { Dashboard } from './dashboardApi'
import { money } from './dashboardTiles'

export type Topic = 'delivery' | 'job' | 'overdue' | 'followUp' | 'approval' | 'expiring' | 'design' | 'send' | 'bill' | 'advance' | 'pay' | 'stock'

/** One thing to do: what, how late, and the page to do it on. */
export interface Attention {
  key: string
  topic: Topic
  to: string
  title: string
  detail?: string
}

/** Topics that are already late, or will be: shown in red. */
export const LATE: Topic[] = ['delivery', 'job', 'overdue']

/** Up to this many of a kind are named one by one; more become one line with the total, so every topic gets a place. */
const NAMED = 2

/** "Chitra Silver: follow-up 3 days late" is a name and what is wrong with it (the server's texts, AlertService). */
function fromAlert(topic: Topic, a: AlertItem): Attention {
  const cut = a.text.lastIndexOf(': ')
  return { key: `alert-${a.id}`, topic, to: a.path, title: cut < 0 ? a.text : a.text.slice(0, cut), detail: cut < 0 ? undefined : a.text.slice(cut + 2) }
}

/**
 * What needs doing today (task H.9), the most urgent topic first. The person's alerts name the record; the dashboard's own figures
 * (their rights, their data scope) add what no alert covers, such as orders to bill, and stand in when there are many of a kind.
 */
export function attention(d: Dashboard, alerts: AlertItem[]): Attention[] {
  const lines: Attention[] = []
  // The server sends the newest alert first; the oldest has waited longest (a quotation that ends sooner was announced sooner).
  const of = (topic: Topic, kind: string) => alerts.filter((a) => a.kind === kind).reverse().map((a) => fromAlert(topic, a))
  const add = (topic: Topic, named: Attention[], n: number | undefined = undefined, to = '', title = '', detail?: string) => {
    // Alerts are made once an hour, the figure is live: at 0 the work is done, whatever an older alert says.
    if (n === 0) return
    // The total counts everything the alerts do, or it is not used: no alert is ever left out silently.
    if (n !== undefined && (n > named.length || (n === named.length && n > NAMED))) lines.push({ key: topic, topic, to, title, detail })
    else lines.push(...named)
  }
  const { orders, production, outstanding, followUps, quotes, payables } = d
  const late = orders?.late
  // These alerts also name orders promised soon, which the late figure does not count: they are lines of their own.
  const deliveries = of('delivery', 'DeliveryAtRisk')
  const isPassed = (l: Attention) => l.detail?.startsWith('promised date passed') ?? false
  add('delivery', deliveries.filter(isPassed), late, '/orders?due=late', count(late ?? 0, 'late order'), 'promised date passed, not yet sent')
  lines.push(...deliveries.filter((l) => !isPassed(l)))
  const lateJobs = production?.late
  const jobs = of('job', 'JobLate')
  // The same rule makes both, so more alerts than late jobs means some are done since the last hourly run: the live figure speaks.
  add('job', lateJobs !== undefined && jobs.length > lateJobs ? [] : jobs, lateJobs, '/production?late=1', count(lateJobs ?? 0, 'late job'), 'on the production board')
  const overdue = outstanding?.overdueInvoices
  add('overdue', of('overdue', 'PaymentOverdue'), overdue, '/outstanding?overdueOnly=true', count(overdue ?? 0, 'overdue invoice'), `${money(outstanding?.overdue ?? 0)} past the due date`)
  const calls = followUps ? followUps.today + followUps.overdue : undefined
  add('followUp', of('followUp', 'FollowUpDue'), calls, '/follow-ups', `${count(calls ?? 0, 'follow-up')} to make`, followUps?.overdue ? `${followUps.overdue} overdue` : 'today')
  const waiting = quotes?.waitingApproval ?? 0
  add('approval', [], waiting, '/quotations?status=PendingApproval', `${count(waiting, 'quotation')} waiting for approval`, money(quotes?.pipeline.find((s) => s.key === 'PendingApproval')?.value ?? 0))
  add('expiring', of('expiring', 'QuoteExpiring'))
  add('design', of('design', 'DesignWaiting'))
  const ready = orders?.byStatus.find((s) => s.key === 'Ready')?.count ?? 0
  add('send', [], ready, '/orders?status=Ready', `${count(ready, 'order')} ready to send`, 'everything is packed')
  const toBill = orders?.notInvoiced ?? 0
  add('bill', [], toBill, '/orders?status=ToBill', `${count(toBill, 'order')} to bill`, 'not yet invoiced')
  const advance = orders?.waitingAdvance ?? 0
  add('advance', [], advance, '/orders?status=WaitingAdvance', `${count(advance, 'order')} waiting for advance`, `${money(orders?.advanceDue ?? 0)} still to come`)
  if (payables && (payables.dueThisWeek > 0 || payables.overdue > 0)) {
    const { dueThisWeek, overdue: owed, billsDueThisWeek } = payables
    const parts = [dueThisWeek > 0 && `${money(dueThisWeek)} due this week`, owed > 0 && `${money(owed)} overdue`]
    add('pay', [], 1, '/payables', billsDueThisWeek > 0 ? `${count(billsDueThisWeek, 'supplier bill')} to pay` : 'Suppliers to pay', parts.filter(Boolean).join(' · '))
  }
  const low = d.lowStock ?? undefined
  add('stock', of('stock', 'LowStock'), low, '/materials?lowStock=true', count(low ?? 0, 'material'), 'at or below the minimum stock')
  return lines
}
