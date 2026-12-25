import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../shared/ui'
import { ChallanPage } from './ChallanPage'
import { challanKey, type Challan } from './dispatchApi'

afterEach(() => vi.unstubAllGlobals())

it('lists what goes with each job card, and adds no unit it does not know (task H.2)', () => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(challanKey(3), {
    id: 3, number: 'DC/0003', challanDate: '2026-12-25', orderId: 7, orderNumber: 'SO/0007', customerId: 1, customerName: 'Gem', deliverTo: 'Main', status: 'Dispatched', packages: [],
    jobs: [{ jobCardId: 9, number: 'JC/0009', title: 'Counter 1', status: 'Done', components: [
      { name: 'Counter set', size: '30 × 12 cm', finish: 'Navy', quantity: 1200, unit: 'Nos' }, { name: 'Lock', size: null, finish: null, quantity: 2, unit: null },
    ] }],
  } as unknown as Challan)
  render(<QueryClientProvider client={client}><ToastProvider><MemoryRouter initialEntries={['/3']}><Routes><Route path="/:id" element={<ChallanPage />} /></Routes></MemoryRouter></ToastProvider></QueryClientProvider>)
  const items = within(screen.getByRole('list', { name: 'Items of JC/0009' })).getAllByRole('listitem')
  expect(items.map((li) => li.textContent)).toEqual(['Counter set 30 × 12 cm · Navy1,200 Nos', 'Lock 2'])
})
