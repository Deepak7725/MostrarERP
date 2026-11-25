import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { Bell } from './Bell'
import { badgeText } from './alertsApi'

const api = vi.hoisted(() => ({
  getAlerts: vi.fn(),
  markAlertRead: vi.fn(() => Promise.resolve()),
  markAllAlertsRead: vi.fn(() => Promise.resolve()),
}))
vi.mock('./alertsApi', async (original) => ({ ...(await original<typeof import('./alertsApi')>()), ...api }))

const alert = (id: number, text: string, isRead = false) => ({ id, kind: 'FollowUpDue', text, path: `/leads/${id}`, createdAtUtc: '2026-11-25T04:00:00Z', isRead })

function show() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Bell />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('The bell (task 1.11)', () => {
  it('writes the count: nothing for zero, 99+ for a lot', () => {
    expect([badgeText(0), badgeText(3), badgeText(100)]).toEqual(['', '3', '99+'])
  })

  it('shows the unread count, lists alerts, reads one on tap and all on request', async () => {
    api.getAlerts.mockResolvedValue({ unread: 2, items: [alert(1, 'Ruby Jewels: follow-up 2 days late'), alert(2, 'QT/0001: valid till today', true)] })
    const user = userEvent.setup()
    show()
    await user.click(await screen.findByRole('button', { name: 'Alerts, 2 unread' }))
    expect(await screen.findByText('Ruby Jewels: follow-up 2 days late')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mark all read' }))
    expect(api.markAllAlertsRead).toHaveBeenCalled()
    await user.click(screen.getByText('Ruby Jewels: follow-up 2 days late'))
    expect(api.markAlertRead).toHaveBeenCalledWith(1)
  })

  it('says so when nothing needs attention', async () => {
    api.getAlerts.mockResolvedValue({ unread: 0, items: [] })
    const user = userEvent.setup()
    show()
    await user.click(await screen.findByRole('button', { name: 'Alerts' }))
    expect(await screen.findByText('Nothing needs you right now.')).toBeInTheDocument()
  })
})
