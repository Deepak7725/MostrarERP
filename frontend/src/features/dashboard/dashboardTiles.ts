import type { StatTone } from '../../shared/ui'
import { count } from '../../shared/lib/count'
import { formatINR, formatNumber } from '../../shared/lib/format'
import { monthStart, type Dashboard } from './dashboardApi'

/** One figure of an area card: a row that opens the list it counts. */
export interface Tile {
  key: string
  to: string
  label: string
  value: string
  footnote?: string
  tone?: StatTone
  /** Nothing there: shown grey, without its footnote. */
  quiet: boolean
}

export const money = (value: number) => formatINR(value, { whole: true })

/** Which figures the person gets: only those whose part came back (their rights), in the order of spec §11. */
export function dashboardTiles(d: Dashboard): { sales: Tile[]; production: Tile[]; stock: Tile[]; money: Tile[] } {
  const thisMonth = `from=${monthStart(d.today)}&to=${d.today}`
  const sales: Tile[] = []
  const production: Tile[] = []
  const stock: Tile[] = []
  const moneyTiles: Tile[] = []
  if (d.followUps) {
    const { today, overdue } = d.followUps
    sales.push({ key: 'followUps', to: '/follow-ups', label: 'Follow-ups today', value: formatNumber(today), footnote: `${formatNumber(overdue)} overdue`, tone: overdue > 0 ? 'warn' : 'default', quiet: !today && !overdue })
  }
  if (d.leads) {
    sales.push({ key: 'leads', to: '/leads?status=open', label: 'Open leads', value: formatNumber(d.leads.open), footnote: `${formatNumber(d.leads.newThisMonth)} new this month`, quiet: !d.leads.open && !d.leads.newThisMonth })
  }
  if (d.quotes) {
    const open = d.quotes.pipeline.reduce((sum, s) => sum + s.value, 0)
    sales.push({ key: 'quotes', to: '/quotations?status=PendingApproval', label: 'Quotes waiting for approval', value: formatNumber(d.quotes.waitingApproval),
      footnote: `${money(open)} in open quotes`, tone: d.quotes.waitingApproval > 0 ? 'warn' : 'default', quiet: !d.quotes.waitingApproval && !open })
  }
  if (d.sales) {
    sales.push({ key: 'sales', to: `/invoices?${thisMonth}`, label: 'Sales this month', value: money(d.sales.thisMonth), footnote: `Last month ${money(d.sales.lastMonth)} · before GST`, quiet: !d.sales.thisMonth && !d.sales.lastMonth })
  }
  if (d.orders) {
    const ready = d.orders.byStatus.find((s) => s.key === 'Ready')?.count ?? 0
    production.push(
      { key: 'inProduction', to: '/orders?status=InProduction', label: 'Orders in production', value: formatNumber(d.orders.inProduction), quiet: !d.orders.inProduction },
      { key: 'ready', to: '/orders?status=Ready', label: 'Ready to send', value: formatNumber(ready), quiet: !ready },
      { key: 'lateOrders', to: '/orders?due=late', label: 'Late orders', value: formatNumber(d.orders.late), footnote: 'Promised date passed, not yet sent', tone: d.orders.late > 0 ? 'bad' : 'default', quiet: !d.orders.late },
      { key: 'dueWeek', to: '/orders?due=week', label: 'Deliveries due this week', value: formatNumber(d.orders.dueThisWeek), quiet: !d.orders.dueThisWeek },
    )
  }
  if (d.production) {
    production.push({ key: 'lateJobs', to: '/production?late=1', label: 'Late jobs', value: formatNumber(d.production.late),
      footnote: `${count(d.production.jobs, 'job')} on the board`, tone: d.production.late > 0 ? 'bad' : 'default', quiet: !d.production.jobs })
  }
  if (d.lowStock !== null) {
    stock.push({ key: 'lowStock', to: '/materials?lowStock=true', label: 'Low stock', value: formatNumber(d.lowStock),
      footnote: 'Materials at or below minimum', tone: d.lowStock > 0 ? 'warn' : 'default', quiet: !d.lowStock })
  }
  if (d.outstanding) {
    const { total, overdue, overdueInvoices } = d.outstanding
    moneyTiles.push(
      { key: 'outstanding', to: '/outstanding', label: 'Outstanding', value: money(total), quiet: !total },
      { key: 'overdue', to: '/outstanding?overdueOnly=true', label: 'Overdue invoices', value: formatNumber(overdueInvoices),
        footnote: `${money(overdue)} past the due date`, tone: overdueInvoices > 0 ? 'bad' : 'default', quiet: !overdueInvoices },
    )
  }
  if (d.collections !== null) {
    moneyTiles.push({ key: 'collections', to: `/receipts?${thisMonth}`, label: 'Collections this month', value: money(d.collections), quiet: !d.collections })
  }
  if (d.orders) {
    moneyTiles.push({ key: 'waitingAdvance', to: '/orders?status=WaitingAdvance', label: 'Waiting for advance', value: formatNumber(d.orders.waitingAdvance),
      footnote: `${money(d.orders.advanceDue)} still to come`, tone: d.orders.waitingAdvance > 0 ? 'warn' : 'default', quiet: !d.orders.waitingAdvance })
  }
  if (d.orders?.notInvoiced != null) {
    moneyTiles.push({ key: 'notInvoiced', to: '/orders?status=ToBill', label: 'Not yet invoiced', value: formatNumber(d.orders.notInvoiced),
      footnote: 'Orders ready, sent or part sent', tone: d.orders.notInvoiced > 0 ? 'warn' : 'default', quiet: !d.orders.notInvoiced })
  }
  if (d.payables) {
    const { overdue, dueThisWeek, billsDueThisWeek } = d.payables
    moneyTiles.push({ key: 'payables', to: '/payables', label: 'Payables due this week', value: money(dueThisWeek),
      footnote: `${count(billsDueThisWeek, 'bill')} · ${money(overdue)} overdue`, tone: overdue > 0 ? 'warn' : 'default', quiet: !dueThisWeek && !overdue })
  }
  if (d.expenses !== null) {
    moneyTiles.push({ key: 'expenses', to: `/expenses?${thisMonth}`, label: 'Expenses this month', value: money(d.expenses), quiet: !d.expenses })
  }
  return { sales, production, stock, money: moneyTiles }
}
