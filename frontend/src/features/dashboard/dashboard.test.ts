import { describe, expect, it } from 'vitest'
import { fromLink, restore } from '../../shared/hooks/useListState'
import type { AlertItem } from '../../app/shell/alertsApi'
import { attention } from './attention'
import type { Dashboard } from './dashboardApi'
import { dashboardTiles } from './dashboardTiles'

const empty: Dashboard = {
  today: '2026-11-29', followUps: null, leads: null, quotes: null, orders: null, production: null, sales: null,
  outstanding: null, collections: null, payables: null, expenses: null, lowStock: null,
}

describe('dashboard', () => {
  it("shows only the cards whose part came back (the person's rights)", () => {
    const none = dashboardTiles(empty)
    expect(Object.values(none).flat()).toHaveLength(0)

    const accounts = dashboardTiles({
      ...empty,
      sales: { thisMonth: 41000, lastMonth: 0, byMonth: [] },
      outstanding: { total: 76580, overdue: 40000, overdueInvoices: 1 },
      collections: 8380,
      expenses: 0,
      orders: { inProduction: 0, late: 0, dueThisWeek: 0, byStatus: [], notInvoiced: 2, waitingAdvance: 3, advanceDue: 125000 },
    })
    expect(accounts.money.map((t) => t.key)).toEqual(['outstanding', 'overdue', 'collections', 'waitingAdvance', 'notInvoiced', 'expenses'])
    expect(accounts.money.find((t) => t.key === 'waitingAdvance')).toMatchObject({ value: '3', footnote: '₹1,25,000 still to come', to: '/orders?status=WaitingAdvance', tone: 'warn' })
    expect(accounts.money.find((t) => t.key === 'notInvoiced')?.to).toBe('/orders?status=ToBill')
    expect(accounts.money.find((t) => t.key === 'overdue')?.to).toBe('/outstanding?overdueOnly=true')
    expect(accounts.money.find((t) => t.key === 'collections')?.to).toBe('/receipts?from=2026-11-01&to=2026-11-29')
    expect(accounts.money.find((t) => t.key === 'overdue')?.tone).toBe('bad')
    expect(accounts.sales.map((t) => t.key)).toEqual(['sales'])
  })

  it('counts the Ready orders as ready to send (task G.1)', () => {
    const { production } = dashboardTiles({ ...empty, orders: { inProduction: 1, late: 0, dueThisWeek: 0, byStatus: [{ key: 'Ready', name: 'Packed', count: 3, value: 0 }], notInvoiced: null, waitingAdvance: 0, advanceDue: 0 } })
    expect(production.find((t) => t.key === 'ready')).toMatchObject({ value: '3', to: '/orders?status=Ready' })
  })

  it('a zero is quiet, unless something beside it is not (task H.9)', () => {
    const { sales, stock } = dashboardTiles({ ...empty, followUps: { today: 0, overdue: 2 }, leads: { open: 0, newThisMonth: 0, newBySource: [] }, lowStock: 2 })
    expect(sales.map((t) => t.quiet)).toEqual([false, true])
    expect(stock).toMatchObject([{ key: 'lowStock', to: '/materials?lowStock=true', quiet: false }])
  })

  it('opens a list with the filters in the link, search cleared', () => {
    const defaults = { filters: { status: 'all', assignedToId: '', due: '' }, sort: '-number' }
    const saved = { ...restore('test.none', defaults), search: 'gold', filters: { status: 'Closed', assignedToId: '7', due: '' } }
    expect(fromLink(saved, defaults, '?due=late').filters).toEqual({ status: 'all', assignedToId: '', due: 'late' })
    expect(fromLink(saved, defaults, '?due=late').search).toBe('')
    expect(fromLink(saved, defaults, '')).toBe(saved)
    expect(fromLink(saved, defaults, '?search=REC%2F0003')).toMatchObject({ search: 'REC/0003', filters: defaults.filters }) // one receipt (task H.3)
    expect(fromLink(saved, defaults, '?nope=1')).toBe(saved)
    const materials = { filters: { categoryId: '', lowStock: false }, sort: 'name' }
    expect(fromLink(restore('test.none2', materials), materials, '?lowStock=true').filters.lowStock).toBe(true)
  })
})

describe('needs attention (task H.9)', () => {
  const alert = (id: number, kind: string, text: string, path = `/x/${id}`): AlertItem => ({ id, kind, text, path, createdAtUtc: '', isRead: false })
  const orders = { inProduction: 0, late: 0, dueThisWeek: 0, byStatus: [], notInvoiced: null, waitingAdvance: 0, advanceDue: 0 }
  const titles = (d: Partial<Dashboard>, alerts: AlertItem[] = []) => attention({ ...empty, ...d }, alerts).map((l) => l.title)

  it('is empty when there is nothing to do', () => {
    expect(titles({})).toEqual([])
    expect(titles({ followUps: { today: 0, overdue: 0 }, orders, lowStock: 0, payables: { total: 9, overdue: 0, dueThisWeek: 0, billsDueThisWeek: 0 } })).toEqual([])
  })

  it('names the record and how late, and opens it', () => {
    expect(attention(empty, [alert(3, 'FollowUpDue', 'Chitra: Silver: follow-up 3 days late', '/leads/3')])).toEqual([
      { key: 'alert-3', topic: 'followUp', to: '/leads/3', title: 'Chitra: Silver', detail: 'follow-up 3 days late' },
    ])
  })

  it('puts what is late first, then the money and the orders waiting', () => {
    expect(titles({ orders: { ...orders, notInvoiced: 1, waitingAdvance: 3, advanceDue: 125000 }, quotes: { waitingApproval: 1, pipeline: [] }, lowStock: 1 },
      [alert(1, 'LowStock', 'VEL Velvet: stock at or below the minimum'), alert(2, 'JobLate', 'JC/0002 Busts: running late')]))
      .toEqual(['JC/0002 Busts', '1 quotation waiting for approval', '1 order to bill', '3 orders waiting for advance', 'VEL Velvet'])
  })

  it('many of a kind become one line that opens the list; two are named', () => {
    const jobs = [1, 2, 3].map((n) => alert(n, 'JobLate', `JC/${n}: running late`))
    const production = (late: number) => ({ production: { jobs: 9, late, columns: [] } })
    expect(attention({ ...empty, ...production(3) }, jobs)).toMatchObject([{ title: '3 late jobs', to: '/production?late=1' }])
    expect(dashboardTiles({ ...empty, ...production(3) }).production).toMatchObject([{ key: 'lateJobs', value: '3', to: '/production?late=1' }])
    expect(titles(production(2), [jobs[1]!, jobs[0]!])).toEqual(['JC/1', 'JC/2']) // the newest comes first from the server
    expect(titles(production(2), jobs.slice(0, 1))).toEqual(['2 late jobs'])
    expect(titles(production(1), jobs)).toEqual(['1 late job']) // two were done since the last hourly run
  })

  it('never drops an alert the total does not count', () => {
    const risk = [3, 2, 1].map((n) => alert(n, 'DeliveryAtRisk', `SO/${n}: promised in 2 days, work still to do`))
    expect(titles({ orders: { ...orders, late: 1 } }, risk)).toEqual(['1 late order', 'SO/1', 'SO/2', 'SO/3'])
    expect(titles({ orders: { ...orders, late: 3 } }, risk)).toEqual(['3 late orders', 'SO/1', 'SO/2', 'SO/3'])
    const passed = alert(9, 'DeliveryAtRisk', 'SO/9: promised date passed 2 days ago, work still to do')
    expect(titles({ orders: { ...orders, late: 1 } }, [passed, ...risk])).toEqual(['SO/9', 'SO/1', 'SO/2', 'SO/3'])
    expect(titles({}, risk)).toHaveLength(3)
  })

  it('work just finished is gone at once, although its alert is cleared only every hour', () => {
    const old = [alert(1, 'PaymentOverdue', 'INV/1 Chitra: ₹100.00 overdue by 2 days'), alert(2, 'LowStock', 'VEL Velvet: stock at or below the minimum')]
    expect(titles({ outstanding: { total: 0, overdue: 0, overdueInvoices: 0 }, lowStock: 0 }, old)).toEqual([])
    expect(titles({}, old)).toHaveLength(2) // no right to see the figure: the alert stays
  })
})
