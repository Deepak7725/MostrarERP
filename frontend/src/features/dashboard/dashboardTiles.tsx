import type { ReactNode } from 'react'
import {
  Clock, Factory, FileClock, HandCoins, Hourglass, IndianRupee, PackageCheck, PackageMinus, PhoneCall, ReceiptText, Scale, TrendingUp, TriangleExclamationPoint, Truck, Users, Wallet,
} from 'lucide-react'
import type { StatTone } from '../../shared/ui'
import { formatINR, formatNumber } from '../../shared/lib/format'
import { monthStart, type Dashboard } from './dashboardApi'

export interface Tile {
  key: string
  to: string
  icon: ReactNode
  label: string
  value: string
  footnote?: string
  tone?: StatTone
}

export const money = (value: number) => formatINR(value, { whole: true })
const count = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`

/** Which cards the person gets: only those whose part came back (their rights), in the order of spec §11. */
export function dashboardTiles(d: Dashboard): { sales: Tile[]; production: Tile[]; money: Tile[] } {
  const thisMonth = `from=${monthStart(d.today)}&to=${d.today}`
  const sales: Tile[] = []
  const production: Tile[] = []
  const moneyTiles: Tile[] = []
  if (d.followUps) {
    sales.push({ key: 'followUps', to: '/follow-ups', icon: <PhoneCall />, label: 'Follow-ups today', value: formatNumber(d.followUps.today),
      footnote: `${formatNumber(d.followUps.overdue)} overdue`, tone: d.followUps.overdue > 0 ? 'warn' : 'default' })
  }
  if (d.leads) {
    sales.push({ key: 'leads', to: '/leads?status=open', icon: <Users />, label: 'Open leads', value: formatNumber(d.leads.open), footnote: `${formatNumber(d.leads.newThisMonth)} new this month` })
  }
  if (d.quotes) {
    const open = d.quotes.pipeline.reduce((sum, s) => sum + s.value, 0)
    sales.push({ key: 'quotes', to: '/quotations?status=PendingApproval', icon: <FileClock />, label: 'Quotes waiting for approval', value: formatNumber(d.quotes.waitingApproval),
      footnote: `${money(open)} in open quotes`, tone: d.quotes.waitingApproval > 0 ? 'warn' : 'default' })
  }
  if (d.sales) {
    sales.push({ key: 'sales', to: `/invoices?${thisMonth}`, icon: <TrendingUp />, label: 'Sales this month', value: money(d.sales.thisMonth), footnote: `Last month ${money(d.sales.lastMonth)} · before GST, less credit notes` })
  }
  if (d.orders) {
    production.push(
      { key: 'inProduction', to: '/orders?status=InProduction', icon: <Factory />, label: 'Orders in production', value: formatNumber(d.orders.inProduction), tone: 'neutral' },
      { key: 'ready', to: '/orders?status=Ready', icon: <PackageCheck />, label: 'Ready to send', value: formatNumber(d.orders.byStatus.find((s) => s.key === 'Ready')?.count ?? 0), footnote: 'Everything is packed' },
      { key: 'lateOrders', to: '/orders?due=late', icon: <TriangleExclamationPoint />, label: 'Late orders', value: formatNumber(d.orders.late), footnote: 'Promised date passed, not yet sent', tone: d.orders.late > 0 ? 'bad' : 'default' },
      { key: 'dueWeek', to: '/orders?due=week', icon: <Truck />, label: 'Deliveries due this week', value: formatNumber(d.orders.dueThisWeek), footnote: 'Promised in the next 7 days' },
    )
  }
  if (d.production) {
    production.push({ key: 'lateJobs', to: '/production', icon: <Hourglass />, label: 'Late jobs', value: formatNumber(d.production.late),
      footnote: `${count(d.production.jobs, 'job')} on the board`, tone: d.production.late > 0 ? 'bad' : 'default' })
  }
  if (d.outstanding) {
    moneyTiles.push(
      { key: 'outstanding', to: '/outstanding', icon: <IndianRupee />, label: 'Outstanding', value: money(d.outstanding.total), footnote: `${money(d.outstanding.overdue)} overdue` },
      { key: 'overdue', to: '/outstanding?overdueOnly=true', icon: <Clock />, label: 'Overdue invoices', value: formatNumber(d.outstanding.overdueInvoices),
        footnote: `${money(d.outstanding.overdue)} past the due date`, tone: d.outstanding.overdueInvoices > 0 ? 'bad' : 'default' },
    )
  }
  if (d.collections !== null) {
    moneyTiles.push({ key: 'collections', to: `/receipts?${thisMonth}`, icon: <HandCoins />, label: 'Collections this month', value: money(d.collections) })
  }
  if (d.orders?.notInvoiced != null) {
    moneyTiles.push({ key: 'notInvoiced', to: '/orders?status=ToBill', icon: <ReceiptText />, label: 'Not yet invoiced', value: formatNumber(d.orders.notInvoiced),
      footnote: 'Ready, dispatched or installed orders still to bill', tone: d.orders.notInvoiced > 0 ? 'warn' : 'default' })
  }
  if (d.payables) {
    moneyTiles.push({ key: 'payables', to: '/payables', icon: <Scale />, label: 'Payables due this week', value: money(d.payables.dueThisWeek),
      footnote: `${count(d.payables.billsDueThisWeek, 'bill')} · ${money(d.payables.overdue)} overdue`, tone: d.payables.overdue > 0 ? 'warn' : 'default' })
  }
  if (d.expenses !== null) {
    moneyTiles.push({ key: 'expenses', to: `/expenses?${thisMonth}`, icon: <Wallet />, label: 'Expenses this month', value: money(d.expenses), tone: 'neutral' })
  }
  if (d.lowStock !== null) {
    moneyTiles.push({ key: 'lowStock', to: '/materials?lowStock=true', icon: <PackageMinus />, label: 'Low stock', value: formatNumber(d.lowStock),
      footnote: 'Materials at or below minimum', tone: d.lowStock > 0 ? 'warn' : 'default' })
  }
  return { sales, production, money: moneyTiles }
}
