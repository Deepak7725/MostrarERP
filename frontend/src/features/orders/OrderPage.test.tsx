import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { OrderPage } from './OrderPage'
import type { Order, OrderProgress } from './ordersApi'

const api = vi.hoisted(() => ({ getOrder: vi.fn(), updateOrder: vi.fn(), actOnOrder: vi.fn(), applyOrderCredit: vi.fn(), takeOffCredit: vi.fn(), getCloseShort: vi.fn(), closeShort: vi.fn() }))
const jobs = vi.hoisted(() => ({ createJobCard: vi.fn(), moveJob: vi.fn(), getJobCardDefaults: async () => ({ targetDate: '2027-01-18' }) }))
vi.mock('../job-cards/jobCardsApi', async (real) => ({ ...(await real<typeof import('../job-cards/jobCardsApi')>()), ...jobs }))
Element.prototype.hasPointerCapture ??= () => false // jsdom has none; a tap on a message's button asks for it
const refused = vi.hoisted(() => new Set<string>())
vi.mock('./ordersApi', async (real) => ({ ...(await real<typeof import('./ordersApi')>()), ...api, getOrderOptions: async () => ({
  statuses: [], people: [{ id: 2, name: 'Meena' }], canAssign: true,
  doers: { resume: 'Salesperson', receive: 'Accounts', jobCard: 'the Owner', job: 'the Owner', challan: 'the Owner', openChallan: 'the Owner', invoice: 'Accounts', planVisit: 'the Owner', openVisit: 'the Owner', refund: 'Accounts' },
}) }))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: (key: string) => !refused.has(key) }))

const progress: OrderProgress = { jobs: 1, jobsLeft: 0, jobId: null, challanId: null, installationId: null, installationDone: false, leftToBill: true, refundDue: 0 }
const order = (more: Partial<Order> = {}) => ({
  id: 7, number: 'SO/0007', orderDate: '2026-12-20', promisedDate: '2027-01-20', customerId: 8, customerName: 'Sri Lakshmi', customerCode: 'CU/0008', quotationId: 3, quotationNumber: 'QT/0003',
  quotationVersion: 2, canOpenQuotation: true, placeOfSupply: '33', status: 'Ready', lines: [], charges: [], advanceRequired: 0, advanceReceived: 0, ownReceived: 0, leftToReceive: 100, approvedDesign: null, shopDesign: null,
  totals: { gross: 100, discount: 0, taxable: 100, cgst: 9, sgst: 9, igst: 0, roundOff: 0, grandTotal: 118, isInterState: false, amountInWords: '' },
  createdAtUtc: '2026-12-20T05:00:00Z', canCancel: true, canEdit: true, canEditAll: false, assignedToId: 2, notes: null, installationRequired: false, progress, version: 1, credits: [], creditAvailable: 0, canUseCredit: false, canTakeOffCredit: false, canCloseShort: false, shortCloseReason: null, ...more,
}) as unknown as Order

function open(o: Order) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  api.getOrder.mockResolvedValue(o)
  const router = createMemoryRouter([{ path: '/orders/:id', element: <OrderPage /> }, { path: '*', element: <p>Elsewhere</p> }], { initialEntries: ['/orders/7'] })
  render(
    <QueryClientProvider client={client}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  )
  return { client, user: userEvent.setup(), at: () => router.state.location.pathname + router.state.location.search }
}

beforeEach(() => {
  refused.clear()
  localStorage.clear()
  sessionStorage.clear()
  for (const call of Object.values(api)) call.mockReset()
  api.updateOrder.mockResolvedValue(order())
  jobs.createJobCard.mockReset().mockResolvedValue({ id: 4, number: 'JC/0004', version: 3, stages: [{ name: 'Making', status: 'InProgress' }] })
  jobs.moveJob.mockReset().mockResolvedValue({})
})

describe('one order (task F.47)', () => {
  it('a Ready order offers New challan first', async () => {
    const { user, at } = open(order())
    await user.click(await screen.findByRole('button', { name: 'New challan' }))
    expect(at()).toBe('/dispatch/challans/new?orderId=7')
  })

  it('the challan is made already: the button opens it', async () => {
    const { user, at } = open(order({ progress: { ...progress, challanId: 5 } }))
    await user.click(await screen.findByRole('button', { name: 'Open challan' }))
    expect(at()).toBe('/dispatch/challans/5')
  })

  it.each([[4, 'Open job', '/job-cards/4'], [null, 'Open the board', '/production']] as const)('in production the main button goes to the work (task G.1)', async (jobId, name, path) => {
    const { user, at } = open(order({ status: 'InProduction', canInvoice: true, progress: { ...progress, jobsLeft: jobId ? 1 : 2, jobId } }))
    expect(await screen.findByText('Next:')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Make invoice' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name }))
    expect(at()).toBe(path)
  })

  describe('Start making (task G.2)', () => {
    const line = { description: 'Counter set', quantity: 2, unit: 'Nos', rate: 50, taxable: 100, gstPercent: 18, finish: null, colour: null, variantLabel: null, lengthMm: null, widthMm: null, heightMm: null }
    const confirmed = () => order({ status: 'Confirmed', lines: [line], progress: { ...progress, jobs: 0 } } as unknown as Partial<Order>)

    it('two taps send one card with the whole order; Undo is offered', async () => {
      const { user } = open(confirmed())
      expect(await screen.findByRole('button', { name: 'Make in parts' })).toBeInTheDocument()
      await user.dblClick(screen.getByRole('button', { name: 'Start making' }))
      const undo = await screen.findByRole('button', { name: 'Undo' }, { timeout: 4000 }) // the tap itself takes TAP_MS (600)
      await waitFor(() => expect(getComputedStyle(undo).pointerEvents).not.toBe('none')) // busy for a moment after the tap
      await user.click(undo)
      expect(jobs.createJobCard).toHaveBeenCalledTimes(1)
      expect(jobs.createJobCard).toHaveBeenCalledWith(7, expect.objectContaining({ title: 'Sri Lakshmi · SO/0007', targetDate: '2027-01-18', components: [expect.objectContaining({ name: 'Counter set', quantity: 2 })] }), true)
      expect(jobs.moveJob).toHaveBeenCalledWith(4, 'undo-move', { version: 3 })
    })

    it('the advance went missing meanwhile: the reason is said and Receive payment takes over', async () => {
      const { user } = open(confirmed())
      const button = await screen.findByRole('button', { name: 'Start making' })
      jobs.createJobCard.mockRejectedValue(new ApiError(422, { detail: 'Production cannot start: the advance received is ₹0.00.' }))
      api.getOrder.mockResolvedValue({ ...confirmed(), advanceRequired: 50 })
      await user.click(button)
      expect((await screen.findAllByText(/Production cannot start/)).length).toBeGreaterThan(0)
      expect(await screen.findByRole('button', { name: 'Receive payment' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Start making' })).toBeNull()
    })
  })

  it('without the right it says who it waits for, with no button of its own', async () => {
    refused.add('dispatch.delivery').add('billing.receipt')
    open(order())
    expect(await screen.findByText('Waiting for the Owner:')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New challan' })).toBeNull()
  })

  it('a cancelled order with money to give back opens its receipts', async () => {
    const { user } = open(order({ status: 'Cancelled', cancelReason: 'Shop closed', progress: { ...progress, refundDue: 500 } }))
    await user.click(await screen.findByRole('button', { name: 'Show receipts' }))
    expect(screen.getByRole('tab', { name: 'Receipts' })).toHaveAttribute('data-state', 'active')
  })

  it('after work started only the date and the installation can be put right; the rest is sent as it was', async () => {
    const { user } = open(order({ status: 'InProduction', notes: 'Call first' }))
    await user.click(await screen.findByRole('button', { name: /More/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    expect(screen.queryByRole('textbox', { name: 'Notes' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Salesperson' })).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: /Installation required/ }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.updateOrder).toHaveBeenCalledWith(7, expect.objectContaining({ installationRequired: true, assignedToId: 2, notes: 'Call first', version: 1 })))
  })

  it('the tick is locked once an installation is planned', async () => {
    const { user } = open(order({ status: 'Dispatched', installationRequired: true, progress: { ...progress, installationId: 3 } }))
    await user.click(await screen.findByRole('button', { name: /More/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    expect(screen.getByRole('checkbox', { name: /Installation required/ })).toBeDisabled()
  })

  it('the Design tab names the 3D design that was quoted, with a link only for who may open it', async () => {
    const o = order({ shopDesign: { id: 9, number: 'SD/0001', revision: 'B', canOpen: true } })
    const { user } = open(o)
    await user.click(await screen.findByRole('tab', { name: 'Design' }))
    expect(screen.getByText(/3D design SD\/0001 Rev B is what the customer approved/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open 3D design' })).toHaveAttribute('href', '/site-designs/9')
    expect(screen.queryByText('No approved design')).toBeNull()
    expect(screen.queryByText(/to see every design revision/)).toBeNull()
  })

  it('without the Site designer right there is no link', async () => {
    refused.add('design.site')
    const { user } = open(order({ shopDesign: { id: 9, number: 'SD/0001', revision: 'B', canOpen: true } }))
    await user.click(await screen.findByRole('tab', { name: 'Design' }))
    expect(screen.getByText(/3D design SD\/0001 Rev B/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open 3D design' })).toBeNull()
  })

  it.each(['Ready', 'Confirmed'] as const)('cancelling a %s order says what happens to the work', async (status) => {
    const { user } = open(order({ status }))
    await user.click(await screen.findByRole('button', { name: /More/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Cancel order' }))
    expect(await screen.findByRole('dialog', { name: 'Cancel this order' })).toBeInTheDocument()
    expect(screen.getByText(/the job cards stop where they are/)).toBeInTheDocument()
  })
})

describe('money follows the customer (task H.3)', () => {
  const credit = { creditAvailable: 80.1, canUseCredit: true, leftToReceive: 100 }
  const box = (name: string) => screen.findByRole('dialog', { name })

  it('Use credit starts with what fits, sends the version of the opening, and everything about money is read again', async () => {
    const { user, client } = open(order(credit))
    const refreshed = vi.spyOn(client, 'invalidateQueries')
    api.applyOrderCredit.mockResolvedValue(order({ version: 2 }))
    await user.click(await screen.findByRole('button', { name: 'Use credit' }))
    await box('Use customer credit')
    expect(screen.getByRole('spinbutton', { name: /^Amount/ })).toHaveValue(80.1)
    await user.dblClick(screen.getAllByRole('button', { name: 'Use credit' }).at(-1)!)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.applyOrderCredit).toHaveBeenCalledTimes(1)
    expect(api.applyOrderCredit).toHaveBeenCalledWith(7, 80.1, 1)
    const keys = refreshed.mock.calls.map(([f]) => String(f?.queryKey?.[0]))
    expect(keys).toEqual(expect.arrayContaining(['orders', 'receipts', 'invoices', 'credit-notes', 'credit-refunds', 'outstanding', 'dashboard']))
  })

  it('starts with the advance that is due, not with all the credit', async () => {
    const { user } = open(order({ creditAvailable: 80.1, canUseCredit: true, leftToReceive: 100, advanceRequired: 50 }))
    await user.click(await screen.findByRole('button', { name: 'Use credit' }))
    expect(await screen.findByRole('spinbutton', { name: /^Amount/ })).toHaveValue(50)
  })

  it('a refused amount stays in the box; a newer order behind it does not lend its version', async () => {
    const { user, client } = open(order(credit))
    api.applyOrderCredit.mockRejectedValue(new ApiError(0, { detail: 'The server could not be reached.' }))
    await user.click(await screen.findByRole('button', { name: 'Use credit' }))
    const amount = await screen.findByRole('spinbutton', { name: /^Amount/ })
    await user.clear(amount)
    await user.type(amount, '50{Enter}')
    await screen.findByText('The server could not be reached.')
    client.setQueryData(['orders', 'one', 7], order({ ...credit, version: 5 }))
    await user.type(amount, '{Enter}')
    await waitFor(() => expect(api.applyOrderCredit).toHaveBeenCalledTimes(2))
    expect(api.applyOrderCredit).toHaveBeenLastCalledWith(7, 50, 1)
    expect(amount).toHaveValue(50)
  })

  it('shows where the credit came from, and takes off what no invoice used', async () => {
    const { user } = open(order({
      canTakeOffCredit: true,
      credits: [{ kind: 'Receipt', sourceId: 3, number: 'REC/0003', date: '2026-12-01', amount: 500, used: 200 }, { kind: 'CreditNote', sourceId: 4, number: 'CN/0004', date: '2026-12-02', amount: 100, used: 0 }],
    }))
    expect(await screen.findByRole('link', { name: 'REC/0003' })).toHaveAttribute('href', '/receipts?search=REC%2F0003')
    expect(screen.getByRole('link', { name: 'CN/0004' })).toHaveAttribute('href', '/credit-notes/4')
    api.takeOffCredit.mockResolvedValue(order({ version: 2 }))
    await user.click(screen.getByRole('button', { name: 'Take credit off' }))
    expect(await box('Take credit off this order?')).toHaveTextContent('₹400.00 goes back')
    await user.click(screen.getAllByRole('button', { name: 'Take credit off' }).at(-1)!)
    await waitFor(() => expect(api.takeOffCredit).toHaveBeenCalledWith(7, 1))
  })

  it('cancelling asks only about the money received on this order, not about credit set on it', async () => {
    const credits = [{ kind: 'Receipt', sourceId: 3, number: 'REC/0003', date: '2026-12-01', amount: 500, used: 0 }] as Order['credits']
    const { user } = open(order({ advanceReceived: 500, credits }))
    api.actOnOrder.mockResolvedValue(order({ status: 'Cancelled' }))
    await user.click(await screen.findByRole('button', { name: /More/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Cancel order' }))
    expect(await box('Cancel this order')).toHaveTextContent('₹500.00 customer credit on this order becomes free credit again')
    expect(screen.queryByRole('combobox', { name: /What happens/ })).toBeNull()
    await user.type(screen.getByRole('textbox', { name: /Why/ }), 'Shop closed')
    await user.click(screen.getByRole('button', { name: 'Cancel order' }))
    await waitFor(() => expect(api.actOnOrder).toHaveBeenCalledWith(7, 'cancel', 1, 'Shop closed', null))
  })

  describe('Close with what was sent', () => {
    const line = { isCharge: false, unit: 'Nos', billed: 0, least: 0 }
    const options = {
      grandTotal: 118, version: 6, jobs: [{ id: 9, number: 'JC/0009', title: 'Trays', status: 'In making' }],
      lines: [
        { ...line, orderLineId: 1, description: 'Counter', ordered: 4, billed: 1, sent: 2, least: 2, suggested: 2 },
        { ...line, orderLineId: 2, description: 'Tray', ordered: 10, sent: null, suggested: null },
        { ...line, orderLineId: 3, description: 'Fitting', isCharge: true, ordered: 1, sent: null, suggested: 1 },
      ],
    }
    const start = async () => {
      api.getCloseShort.mockResolvedValue(options)
      const page = open(order({ canCloseShort: true }))
      await page.user.click(await screen.findByRole('button', { name: /More/ }))
      await page.user.click(await screen.findByRole('menuitem', { name: 'Close with what was sent' }))
      await screen.findByLabelText('Keep on the order of Counter')
      return page
    }
    const press = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Close with what was sent' }))

    it('is offered only when the server says so', async () => {
      const { user } = open(order())
      await user.click(await screen.findByRole('button', { name: /More/ }))
      expect(await screen.findByRole('menuitem', { name: 'Cancel order' })).toBeInTheDocument()
      expect(screen.queryByRole('menuitem', { name: 'Close with what was sent' })).toBeNull()
    })

    it('an unknown number is left empty, must be typed, and is never sent as 0', async () => {
      const { user } = await start()
      expect(screen.getByLabelText('Keep on the order of Counter')).toHaveValue('2')
      expect(screen.getByLabelText('Keep on the order of Tray')).toHaveValue('')
      expect(screen.getByLabelText('Keep on the order of Fitting')).toHaveValue('1')
      expect(screen.getByText('Not known')).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toHaveTextContent('This job card is cancelled: JC/0009 Trays (In making)')
      await user.type(screen.getByRole('textbox', { name: /^Why/ }), 'Budget over')
      await press(user)
      expect(screen.getByLabelText('Keep on the order of Tray')).toHaveAccessibleDescription('Type how many were sent.')
      expect(api.closeShort).not.toHaveBeenCalled()
      await user.type(screen.getByLabelText('Keep on the order of Tray'), '7{Enter}')
      expect(api.closeShort).not.toHaveBeenCalled() // Enter in a box never closes the order
      api.closeShort.mockResolvedValue(order({ status: 'Closed', shortCloseReason: 'Budget over' }))
      await press(user)
      await waitFor(() => expect(api.closeShort).toHaveBeenCalledWith(7, {
        reason: 'Budget over', version: 6, lines: [{ orderLineId: 1, quantity: 2 }, { orderLineId: 2, quantity: 7 }, { orderLineId: 3, quantity: 1 }],
      }))
    })

    it('a refusal is shown on its line and nothing typed is lost', async () => {
      const { user } = await start()
      await user.type(screen.getByLabelText('Keep on the order of Tray'), '7')
      await user.type(screen.getByRole('textbox', { name: /^Why/ }), 'Budget over')
      api.closeShort.mockRejectedValue(new ApiError(400, { errors: { 'lines[1].quantity': ['8 were sent already.'] } }))
      await press(user)
      await waitFor(() => expect(screen.getByLabelText('Keep on the order of Tray')).toHaveAccessibleDescription('8 were sent already.'))
      expect(screen.getByLabelText('Keep on the order of Tray')).toHaveValue('7')
      expect(screen.getByRole('textbox', { name: /^Why/ })).toHaveValue('Budget over')
    })

    it('the reason shows on the order afterwards', async () => {
      open(order({ status: 'Closed', shortCloseReason: 'Budget over' }))
      expect(await screen.findByText(/Closed with what was sent: Budget over/)).toBeInTheDocument()
    })
  })
})
