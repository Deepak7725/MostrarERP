import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { ChallanFormPage } from './ChallanFormPage'

const job = (jobCardId: number, title: string) => ({ jobCardId, number: `JC/${jobCardId}`, title, components: [] })
vi.mock('./dispatchApi', async (real) => ({
  ...(await real<typeof import('./dispatchApi')>()),
  getDispatchOptions: async () => ({ orderId: 7, orderNumber: 'SO/7', customerName: 'Ruby', defaultShowroomId: null, showrooms: [], packedJobs: [job(1, 'Trays'), job(2, 'Busts')] }),
}))

it('a job card brings its own box and takes it away; a box the person renamed stays', async () => {
  const router = createMemoryRouter([{ path: '/dispatch/challans/new', element: <ChallanFormPage /> }], { initialEntries: ['/dispatch/challans/new?orderId=7'] })
  render(<QueryClientProvider client={new QueryClient()}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  const user = userEvent.setup()
  const trays = await screen.findByRole('checkbox', { name: /Trays/ })
  const boxes = () => screen.queryAllByRole<HTMLInputElement>('textbox', { name: /^Box \d/ }).map((b) => b.value)
  expect(boxes()).toEqual(['Trays', 'Busts'])

  await user.click(trays)
  expect(boxes()).toEqual(['Busts'])
  await user.click(trays)
  expect(boxes()).toEqual(['Busts', 'Trays'])

  await user.type(screen.getByRole('textbox', { name: /^Box 2/ }), ', 4 per box')
  await user.click(trays)
  expect(boxes()).toEqual(['Busts', 'Trays, 4 per box'])
})
