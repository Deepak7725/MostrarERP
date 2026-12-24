import { describe, expect, it } from 'vitest'
import { fromLink, restore } from '../../shared/hooks/useListState'
import type { Dashboard } from './dashboardApi'
import { dashboardTiles } from './dashboardTiles'

const empty: Dashboard = {
  today: '2026-11-29', followUps: null, leads: null, quotes: null, orders: null, production: null, sales: null,
  outstanding: null, collections: null, payables: null, expenses: null, lowStock: null,
}

describe('dashboard', () => {
  it("shows only the cards whose part came back (the person's rights)", () => {
    const none = dashboardTiles(empty)
    expect([...none.sales, ...none.production, ...none.money]).toHaveLength(0)

    const accounts = dashboardTiles({
      ...empty,
      sales: { thisMonth: 41000, lastMonth: 0, byMonth: [] },
      outstanding: { total: 76580, overdue: 40000, overdueInvoices: 1 },
      collections: 8380,
      expenses: 0,
      orders: { inProduction: 0, late: 0, dueThisWeek: 0, byStatus: [], notInvoiced: 2 },
    })
    expect(accounts.money.map((t) => t.key)).toEqual(['outstanding', 'overdue', 'collections', 'notInvoiced', 'expenses'])
    expect(accounts.money.find((t) => t.key === 'notInvoiced')?.to).toBe('/orders?status=ToBill')
    expect(accounts.money.find((t) => t.key === 'overdue')?.to).toBe('/outstanding?overdueOnly=true')
    expect(accounts.money.find((t) => t.key === 'collections')?.to).toBe('/receipts?from=2026-11-01&to=2026-11-29')
    expect(accounts.money.find((t) => t.key === 'overdue')?.tone).toBe('bad')
    expect(accounts.sales.map((t) => t.key)).toEqual(['sales'])
  })

  it('counts the Ready orders as ready to send (task G.1)', () => {
    const { production } = dashboardTiles({ ...empty, orders: { inProduction: 1, late: 0, dueThisWeek: 0, byStatus: [{ key: 'Ready', name: 'Packed', count: 3, value: 0 }], notInvoiced: null } })
    expect(production.find((t) => t.key === 'ready')).toMatchObject({ value: '3', to: '/orders?status=Ready' })
  })

  it('opens a list with the filters in the link, search cleared', () => {
    const defaults = { filters: { status: 'all', assignedToId: '', due: '' }, sort: '-number' }
    const saved = { ...restore('test.none', defaults), search: 'gold', filters: { status: 'Closed', assignedToId: '7', due: '' } }
    expect(fromLink(saved, defaults, '?due=late').filters).toEqual({ status: 'all', assignedToId: '', due: 'late' })
    expect(fromLink(saved, defaults, '?due=late').search).toBe('')
    expect(fromLink(saved, defaults, '')).toBe(saved)
    expect(fromLink(saved, defaults, '?nope=1')).toBe(saved)
    const materials = { filters: { categoryId: '', lowStock: false }, sort: 'name' }
    expect(fromLink(restore('test.none2', materials), materials, '?lowStock=true').filters.lowStock).toBe(true)
  })
})
