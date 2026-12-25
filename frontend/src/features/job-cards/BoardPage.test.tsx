import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { BoardPage } from './BoardPage'
import type { BoardCard } from './jobCardsApi'

const getBoard = vi.hoisted(() => vi.fn())
vi.mock('./jobCardsApi', async (real) => ({ ...(await real<typeof import('./jobCardsApi')>()), getBoard }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: () => true, useWho: () => () => 'the Owner' }))

const card = (id: number, column: string, lateReason: BoardCard['lateReason']): BoardCard => ({
  id, number: `JC/${id}`, title: `Job ${id}`, orderId: 1, orderNumber: 'SO/1', customerName: 'Ruby', targetDate: '2026-12-20', status: 'Open', column,
  stages: ['Cutting'], currentStage: -1, atQc: false, nextStage: 'Cutting', late: lateReason !== null, lateReason, onHold: false, version: 1,
})

function open(path: string, cards: BoardCard[]) {
  getBoard.mockResolvedValue({ columns: [{ key: 'open', name: 'Not started', isQc: false }, { key: 's:Cutting', name: 'Cutting', isQc: false }, { key: 'packed', name: 'Packed', isQc: false }], cards, canMove: true, canMoveBack: false })
  const router = createMemoryRouter([{ path: '/production', element: <BoardPage /> }], { initialEntries: [path] })
  render(<QueryClientProvider client={new QueryClient()}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return { user: userEvent.setup(), search: () => router.state.location.search }
}

it('?late=1 shows only the late jobs with the reason, and the switch goes to all jobs and back (task J.4)', async () => {
  const { user, search } = open('/production?late=1', [card(1, 'open', 'TimeShort'), card(2, 's:Cutting', 'StageOver'), card(3, 's:Cutting', 'TargetPassed'), card(4, 'packed', null)])
  expect(await screen.findByRole('radio', { name: 'Late (3)' })).toBeChecked()
  for (const words of ['Late: Too few days left', 'Late: Stage over its days', 'Late: Target date passed']) expect(screen.getByText(words)).toBeInTheDocument()
  expect(screen.queryByText('Job 4')).not.toBeInTheDocument()
  expect(screen.queryByRole('radiogroup', { name: 'Stage' })).not.toBeInTheDocument()
  // Only stages with a late job; on a phone the picked columns are the ones shown.
  expect(['Not started', 'Cutting'].map((name) => screen.getByRole('region', { name }).dataset.picked)).toEqual(['true', 'true'])
  expect(screen.queryByRole('region', { name: 'Packed' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('radio', { name: 'All jobs' }))
  expect(screen.getByText('Job 4')).toBeInTheDocument()
  expect(screen.getByRole('radiogroup', { name: 'Stage' })).toBeInTheDocument()
  expect(search()).toBe('')
  await user.click(screen.getByRole('radio', { name: 'Late (3)' }))
  expect(search()).toBe('?late=1')
})

it('says so when no job is late', async () => {
  open('/production?late=1', [card(4, 'packed', null)])
  expect(await screen.findByText('No late jobs')).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Late (0)' })).toBeChecked()
  expect(screen.queryByText('Job 4')).not.toBeInTheDocument()
})
