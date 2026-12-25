import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { DashboardPage } from './DashboardPage'

const answers = vi.hoisted((): { dashboard: object; alerts: object[] } => ({ dashboard: {}, alerts: [] }))
vi.mock('./dashboardApi', async (real) => ({ ...(await real<typeof import('./dashboardApi')>()), getDashboard: () => Promise.resolve(answers.dashboard) }))
vi.mock('../../app/shell/alertsApi', async (real) => ({ ...(await real<typeof import('../../app/shell/alertsApi')>()), getAlerts: () => Promise.resolve({ unread: 0, items: answers.alerts }) }))

const none = {
  today: '2026-12-25', followUps: null, leads: null, quotes: null, orders: null, production: null, sales: null,
  outstanding: null, collections: null, payables: null, expenses: null, lowStock: null,
}
const show = async (dashboard: object, alerts: object[] = []) => {
  Object.assign(answers, { dashboard: { ...none, ...dashboard }, alerts })
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><DashboardPage /></MemoryRouter></QueryClientProvider>)
  const card = await screen.findByRole('region', { name: 'Needs attention' })
  await vi.waitFor(() => expect(card.querySelector('[aria-busy]')).toBeNull())
  return card
}

it('someone with very few rights gets one calm line and no empty frames', async () => {
  expect(await show({})).toHaveTextContent('Nothing needs you right now.')
  expect(screen.getAllByRole('region')).toHaveLength(1)
})

it('only the parts that came back; breakdowns with nothing in them are left out', async () => {
  await show({ quotes: { waitingApproval: 0, pipeline: [{ key: 'Draft', name: 'Draft', count: 0, value: 0 }] }, sales: { thisMonth: 0, lastMonth: 0, byMonth: [{ month: '2026-12-01', value: 0 }] } })
  expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Needs attention', 'Sales'])
  expect(within(screen.getByRole('region', { name: 'Sales' })).getByRole('link', { name: /Sales this month/ })).toHaveAttribute('href', '/invoices?from=2026-12-01&to=2026-12-25')
})

it('shows eight lines first, and the rest on Show all', async () => {
  const card = await show({}, Array.from({ length: 10 }, (_, i) => ({ id: i, kind: 'QuoteExpiring', text: `QT/${i}: valid till today`, path: `/quotations/${i}`, createdAtUtc: '', isRead: false })))
  expect(within(card).getAllByRole('link')).toHaveLength(8)
  await userEvent.click(within(card).getByRole('button', { name: 'Show all 10' }))
  expect(within(card).getAllByRole('link')).toHaveLength(10)
})
