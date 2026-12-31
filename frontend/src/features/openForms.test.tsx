import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../shared/api/http'
import { ToastProvider } from '../shared/ui'
import { PERMISSIONS_KEY } from './auth/permissions'
import { ScreenGate } from './auth/ScreenGate'
import { LeadFormPage } from './crm/LeadFormPage'
import { LeadPage } from './crm/LeadPage'
import { leadKey } from './crm/leadsApi'
import { InvoicePage } from './invoices/InvoicePage'
import { invoiceKey } from './invoices/invoicesApi'
import { BoardPage } from './job-cards/BoardPage'
import { BOARD_KEY } from './job-cards/jobCardsApi'
import { OrderPage } from './orders/OrderPage'
import { orderKey } from './orders/ordersApi'
import { CompanySection } from './settings/CompanySection'
import { RolesSection } from './settings/RolesSection'
import { COMPANY_KEY } from './settings/settingsApi'
import { UsersSection } from './settings/UsersSection'
import { ROLES_KEY } from './settings/usersApi'

// Task F.48: a refresh in the background never takes away what was typed, and a save after it sends the version the form was opened with.
const api = vi.hoisted(() => ({
  getLead: vi.fn(), updateLead: vi.fn(), getInvoice: vi.fn(), updateInvoice: vi.fn(), cancelInvoice: vi.fn(), getOrder: vi.fn(), updateOrder: vi.fn(),
  getBoard: vi.fn(), moveJob: vi.fn(), getCompany: vi.fn(), saveCompany: vi.fn(), getRole: vi.fn(), updateRole: vi.fn(), getPermissions: vi.fn(),
  followUpDone: vi.fn(), changeLeadStatus: vi.fn(), getUser: vi.fn(), updateUser: vi.fn(),
}))
const STATUSES = vi.hoisted(() => [{ key: 'New', name: 'New', canSetByHand: true, isOpen: true }, { key: 'Contacted', name: 'Contacted', canSetByHand: true, isOpen: true }])
vi.mock('./crm/leadsApi', async (real) => ({
  ...(await real<typeof import('./crm/leadsApi')>()), getLead: api.getLead, updateLead: api.updateLead, changeLeadStatus: api.changeLeadStatus, findLeadsByMobile: async () => [],
  getLeadOptions: async () => ({ sources: [{ id: 1, name: 'Walk-in' }], lostReasons: [], people: [{ id: 2, name: 'Asha' }], canAssign: true, followUpRequired: false, defaultStateCode: '33', statuses: STATUSES }),
}))
vi.mock('./crm/followUpsApi', async (real) => ({ ...(await real<typeof import('./crm/followUpsApi')>()), followUpDone: api.followUpDone, getFollowUpOptions: async () => ({ statuses: STATUSES, lostReasons: [], followUpRequired: false }) }))
vi.mock('./invoices/invoicesApi', async (real) => ({ ...(await real<typeof import('./invoices/invoicesApi')>()), getInvoice: api.getInvoice, updateInvoice: api.updateInvoice, cancelInvoice: api.cancelInvoice, getInvoiceStatuses: async () => [] }))
vi.mock('./orders/ordersApi', async (real) => ({ ...(await real<typeof import('./orders/ordersApi')>()), getOrder: api.getOrder, updateOrder: api.updateOrder, getOrderOptions: async () => ({ statuses: [], people: [], canAssign: false, doers: {} }) }))
vi.mock('./dispatch/dispatchApi', async (real) => ({ ...(await real<typeof import('./dispatch/dispatchApi')>()), getDispatchOptions: async () => ({ canNewChallan: false }) }))
vi.mock('./job-cards/jobCardsApi', async (real) => ({ ...(await real<typeof import('./job-cards/jobCardsApi')>()), getBoard: api.getBoard, moveJob: api.moveJob }))
vi.mock('./settings/settingsApi', async (real) => ({ ...(await real<typeof import('./settings/settingsApi')>()), getCompany: api.getCompany, saveCompany: api.saveCompany, getBankAccounts: async () => [] }))
vi.mock('./settings/usersApi', async (real) => ({
  ...(await real<typeof import('./settings/usersApi')>()), getRole: api.getRole, updateRole: api.updateRole, getUser: api.getUser, updateUser: api.updateUser, getPermissionScreens: async () => [],
  getUserOptions: async () => ({ roles: [{ id: 5, name: 'Accounts', isFullAccess: false }], branches: [{ id: 1, name: 'Coimbatore', isActive: true }], activeUsers: 1, maxActiveUsers: 5 }),
  getUsers: async () => ({ items: [{ id: 3, fullName: 'Ravi', email: 'ravi@x.test', mobile: '9847012345', roles: ['Accounts'], defaultBranch: 'Coimbatore', isActive: true, lastSignInAtUtc: null }], total: 1, page: 1, pageSize: 25 }),
  getRoles: async () => [{ id: 5, name: 'Accounts', isFullAccess: false, userCount: 1 }],
}))
vi.mock('./auth/permissions', async (real) => ({ ...(await real<typeof import('./auth/permissions')>()), usePermission: () => true }))
vi.mock('./auth/useSession', () => ({ useSession: () => ({ id: 2, fullName: 'Asha' }) }))
vi.mock('../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))

const lost = () => new ApiError(0, { detail: 'The server could not be reached.' })
const stale = () => new ApiError(409, { detail: 'This record was changed by someone else after you opened it.', code: 'stale' })
const permissions = { isSuperAdmin: false, isFullAccess: true, canSeeCost: true, maxDiscountPercent: null, poApprovalLimit: null, screens: { 'crm.lead': { actions: ['view'], scope: 'All' } }, offScreens: [] }

function open(path: string, route: RouteObject, cached: [readonly unknown[], unknown][] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(PERMISSIONS_KEY, permissions)
  for (const [key, data] of cached) client.setQueryData(key, data)
  const router = createMemoryRouter([route, { path: '*', element: <p>Elsewhere</p> }], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return { client, router, user: userEvent.setup() }
}
/** A slow answer: `land` lets it arrive. */
function slow<T>(mock: ReturnType<typeof vi.fn>) {
  let land: (v: T) => void = () => {}
  let fail: (e: unknown) => void = () => {}
  mock.mockReturnValue(new Promise<T>((ok, no) => { land = ok; fail = no }))
  const settle = async (go: () => void) => act(async () => { go(); await new Promise((r) => setTimeout(r, 20)) })
  return { land: (v: T) => settle(() => land(v)), fail: () => settle(() => fail(lost())) }
}
const arrives = (client: QueryClient, key: readonly unknown[], data: unknown) => act(async () => { client.setQueryData(key, data); await new Promise((r) => setTimeout(r, 20)) })
const refetch = (client: QueryClient, key: readonly unknown[]) => act(async () => { await client.invalidateQueries({ queryKey: key }); await new Promise((r) => setTimeout(r, 20)) })

beforeEach(() => {
  localStorage.clear()
  Object.values(api).forEach((f) => f.mockReset())
  api.getPermissions.mockResolvedValue(permissions)
})

describe('a form page (lead)', () => {
  const lead = (more: object) => ({
    id: 4, number: 'LD/0004', sourceId: 1, source: 'Walk-in', businessName: 'Ruby Jewels', contactName: 'Raju', mobile: '9847012345', email: null, city: 'Coimbatore', stateCode: '33',
    assignedToId: 2, assignedTo: 'Asha', notes: null, status: 'New', nextFollowUpDate: null, version: 1, ...more,
  })
  const page = { path: '/leads/:id/edit', element: <LeadFormPage /> }
  const name = () => screen.findByRole('textbox', { name: /^Showroom name/ })

  it('typed text stays when a newer copy lands, and Save sends the old version so nothing is written over', async () => {
    const answer = slow(api.getLead)
    const { user } = open('/leads/4/edit', page, [[leadKey(4), lead({})]])
    await user.type(await name(), ' and Sons')
    await answer.land(lead({ version: 2, businessName: 'Ruby Gold' }))
    expect(await name()).toHaveValue('Ruby Jewels and Sons')
    api.updateLead.mockRejectedValue(stale())
    await user.click(screen.getByRole('button', { name: /^Save/ }))
    await screen.findByText(/changed by someone else after you opened it\. Copy anything you typed/)
    expect(api.updateLead).toHaveBeenCalledWith(4, expect.objectContaining({ version: 1 }))
    expect(await name()).toHaveValue('Ruby Jewels and Sons')
  })

  it('nothing typed: the newer copy is shown', async () => {
    const answer = slow(api.getLead)
    open('/leads/4/edit', page, [[leadKey(4), lead({})]])
    await name()
    await answer.land(lead({ version: 2, businessName: 'Ruby Gold' }))
    expect(await name()).toHaveValue('Ruby Gold')
  })

  it('a refresh that fails leaves the form open', async () => {
    const answer = slow(api.getLead)
    const { user } = open('/leads/4/edit', page, [[leadKey(4), lead({})]])
    await user.type(await name(), ' and Sons')
    await answer.fail()
    expect(await name()).toHaveValue('Ruby Jewels and Sons')
  })

  it('a refusal about something without a box on the screen is shown too', async () => {
    api.getLead.mockResolvedValue(lead({}))
    api.updateLead.mockRejectedValue(new ApiError(400, { errors: { branchId: ['This branch is closed.'] } }))
    const { user } = open('/leads/4/edit', page)
    await user.type(await name(), ' and Sons')
    await user.click(screen.getByRole('button', { name: /^Save/ }))
    expect(await screen.findByText(/This branch is closed\./)).toBeInTheDocument()
  })

  it.each([
    ['Follow-up done', api.followUpDone, async (user: ReturnType<typeof userEvent.setup>) => user.type(await screen.findByRole('textbox', { name: /^What happened/ }), 'Called')],
    ['Change status', api.changeLeadStatus, async (user: ReturnType<typeof userEvent.setup>) => user.selectOptions(await screen.findByRole('combobox', { name: /^New status/ }), 'Contacted')],
  ])('the %s box sends the version it was opened with', async (button, call, fill) => {
    const detail = { canEdit: true, canChangeStatus: true, canDelete: true, canConvert: true, quotations: [], siteDesigns: [] }
    api.getLead.mockResolvedValue(lead(detail))
    call.mockRejectedValue(stale())
    const { client, user } = open('/leads/4', { path: '/leads/:id', element: <LeadPage /> })
    if (button === 'Change status') {
      (await screen.findByRole('button', { name: 'More' })).focus()
      await user.keyboard('{Enter}')
      await user.click(await screen.findByRole('menuitem', { name: button }))
    } else await user.click(await screen.findByRole('button', { name: button }))
    await fill(user)
    await arrives(client, leadKey(4), lead({ ...detail, version: 2, nextFollowUpDate: '2027-02-01' }))
    await user.click(screen.getByRole('button', { name: /^Save/ }))
    await waitFor(() => expect(call).toHaveBeenCalledWith(4, expect.objectContaining({ version: 1 })))
  })

  it('an address that is not a number shows the error page, not a crash', async () => {
    api.getInvoice.mockRejectedValue(new ApiError(404, {}))
    open('/invoices/abc', { path: '/invoices/:id', element: <InvoicePage /> })
    expect(await screen.findByText('Could not open this invoice')).toBeInTheDocument()
  })

  it('no data at all: the error page', async () => {
    api.getLead.mockRejectedValue(lost())
    open('/leads/4/edit', page)
    expect(await screen.findByText('Could not load this lead')).toBeInTheDocument()
  })
})

it('a failed check of the rights does not take the page away', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
  const { client, user } = open('/leads', { path: '/leads', element: <ScreenGate item={{ path: '/leads', screens: ['crm.lead'] }}><input aria-label="Notes" /></ScreenGate> })
  await user.type(screen.getByLabelText('Notes'), 'Two counters')
  await refetch(client, PERMISSIONS_KEY)
  expect(client.getQueryState(PERMISSIONS_KEY)?.status).toBe('error')
  expect(screen.getByLabelText('Notes')).toHaveValue('Two counters')
  vi.unstubAllGlobals()
})

describe('the invoice page', () => {
  const totals = { taxable: 100, cgst: 9, sgst: 9, igst: 0, roundOff: 0, grandTotal: 118, isInterState: false, amountInWords: '' }
  const invoice = (more: object) => ({
    id: 6, number: null, status: 'Draft', customerId: 3, customerName: 'Ruby Jewels', orderId: 7, orderNumber: 'SO/7', invoiceDate: '2026-12-01', dueDate: '2026-12-31', placeOfSupply: '33', totals,
    lines: [{ salesOrderLineId: 1, description: 'Counter', details: null, quantity: 2, unit: 'Nos', ordered: 4, leftToBill: 4, hsnCode: '4421', hsnFromOrder: true, rate: 50, discountPercent: 0, taxable: 100, gst: 18, gstPercent: 18, amount: 118 }],
    advances: [], payments: [], creditNotes: [], advanceAvailable: 0, balance: 118, creditAvailable: 0, canEdit: true, version: 1, ...more,
  })
  const page = { path: '/invoices/:id', element: <InvoicePage /> }

  it('a typed Draft quantity stays, with its version; after a good save the saved copy shows', async () => {
    api.getInvoice.mockResolvedValue(invoice({}))
    const { client, user } = open('/invoices/6', page)
    const qty = async () => screen.findByLabelText('Line 1 quantity')
    await user.clear(await qty())
    await user.type(await qty(), '3')
    await arrives(client, invoiceKey(6), invoice({ version: 2 }))
    expect(await qty()).toHaveValue('3')
    const saved = invoice({ version: 5, lines: [{ ...invoice({}).lines[0], quantity: 3, amount: 177 }] })
    api.updateInvoice.mockResolvedValue(saved)
    api.getInvoice.mockResolvedValue(saved)
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(screen.getByText('₹177.00')).toBeInTheDocument())
    expect(api.updateInvoice.mock.calls[0][1]).toMatchObject({ version: 1 })
  })

  it('Cancel on a Draft shows the newer copy that waited', async () => {
    api.getInvoice.mockResolvedValue(invoice({}))
    const { client, user } = open('/invoices/6', page)
    await user.type(await screen.findByLabelText('Line 1 quantity'), '5')
    await arrives(client, invoiceKey(6), invoice({ version: 2, lines: [{ ...invoice({}).lines[0], quantity: 4 }] }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.getByLabelText('Line 1 quantity')).toHaveValue('4'))
  })

  it('going straight to another Draft shows its own quantities, and no open box comes along', async () => {
    const other = invoice({ id: 9, lines: [{ ...invoice({}).lines[0], quantity: 1 }] })
    api.getInvoice.mockImplementation(async (id: number) => (id === 9 ? other : invoice({ canRaise: true })))
    const { user, router } = open('/invoices/6', page, [[invoiceKey(6), invoice({ canRaise: true })], [invoiceKey(9), other]])
    await user.click(await screen.findByRole('button', { name: 'Raise invoice' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await act(async () => { await router.navigate('/invoices/9') })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByLabelText('Line 1 quantity')).toHaveValue('1')
  })

  it('a typed reason stays in its box; closing the box shows the newer copy', async () => {
    api.getInvoice.mockResolvedValue(invoice({ number: 'INV/6', status: 'Raised', canEdit: false, canCancel: true }))
    const { client, user } = open('/invoices/6', page)
    await user.click(await screen.findByRole('button', { name: 'Cancel invoice' }))
    await user.type(await screen.findByRole('textbox'), 'Wrong customer')
    await arrives(client, invoiceKey(6), invoice({ number: 'INV/6', status: 'Raised', canEdit: false, canCancel: true, customerName: 'Ruby Gold', version: 2 }))
    expect(screen.getByRole('textbox')).toHaveValue('Wrong customer')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.getAllByText('Ruby Gold').length).toBeGreaterThan(0))
  })
})

it('the order Edit box sends the version it was filled from', async () => {
  const order = (more: object) => ({
    id: 7, number: 'SO/0007', orderDate: '2026-12-20', promisedDate: '2027-01-20', customerId: 8, customerName: 'Sri Lakshmi', customerCode: 'CU/0008', quotationId: 3, quotationNumber: 'QT/0003', quotationVersion: 2, canOpenQuotation: true,
    placeOfSupply: '33', status: 'Confirmed', lines: [], charges: [], advanceRequired: 0, advanceReceived: 0, ownReceived: 0, leftToReceive: 100, approvedDesign: null, shopDesign: null, installationRequired: false, assignedToId: 2, notes: null, credits: [], creditAvailable: 0,
    totals: { gross: 100, discount: 0, taxable: 100, cgst: 9, sgst: 9, igst: 0, roundOff: 0, grandTotal: 118, isInterState: false, amountInWords: '' }, createdAtUtc: '2026-12-20T05:00:00Z', canEdit: true, canEditAll: true, version: 1, ...more,
    progress: { jobs: 0, jobsLeft: 0, jobId: null, challanId: null, installationId: null, installationDone: false, leftToBill: true, refundDue: 0 },
  })
  api.getOrder.mockResolvedValue(order({}))
  api.updateOrder.mockRejectedValue(stale())
  const { client, user } = open('/orders/7', { path: '/orders/:id', element: <OrderPage /> })
  const more = await screen.findByRole('button', { name: 'More' })
  more.focus()
  await user.keyboard('{Enter}')
  await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
  await user.type(await screen.findByRole('textbox', { name: /^Notes/ }), 'Call first')
  await arrives(client, orderKey(7), order({ version: 2, promisedDate: '2027-02-10' }))
  await user.click(screen.getByRole('button', { name: /^Save/ }))
  await waitFor(() => expect(api.updateOrder).toHaveBeenCalledWith(7, expect.objectContaining({ version: 1, notes: 'Call first', promisedDate: '2027-01-20' })))
})

it('the production board keeps an open QC box when a refresh fails or brings a newer card', async () => {
  const board = (version: number) => ({
    canMove: true, canMoveBack: true, columns: [{ key: 'qc', name: 'QC' }],
    cards: [{ id: 1, number: 'JC/0001', title: 'Counter', customerName: 'Ruby', orderNumber: 'SO/1', column: 'qc', version, status: 'QC', stages: ['Cutting', 'QC', 'Packing'], currentStage: 1, atQc: true, nextStage: 'Packing', onHold: false, targetDate: '2026-12-30' }],
  })
  api.getBoard.mockResolvedValue(board(1))
  api.moveJob.mockRejectedValue(stale())
  const { client, user } = open('/board', { path: '/board', element: <BoardPage /> })
  await user.click(await screen.findByRole('button', { name: 'QC check' }))
  await user.type(screen.getByRole('textbox', { name: /^Note/ }), 'Polish the edge')
  api.getBoard.mockRejectedValue(lost())
  await refetch(client, BOARD_KEY)
  expect(screen.getByRole('textbox', { name: /^Note/ })).toHaveValue('Polish the edge')
  await arrives(client, BOARD_KEY, board(2))
  await user.click(screen.getByRole('button', { name: 'QC passed' }))
  await waitFor(() => expect(api.moveJob).toHaveBeenCalledWith(1, 'qc-pass', expect.objectContaining({ version: 1 })))
})

it.each([['moves to another column', { column: 'packing', atQc: false, currentStage: 2, nextStage: null }], ['goes on hold', { onHold: true }]])('the production board keeps the QC box when the job %s', async (_, change) => {
  const card = { id: 1, number: 'JC/0001', title: 'Counter', customerName: 'Ruby', orderNumber: 'SO/1', column: 'qc', version: 1, status: 'QC', stages: ['Cutting', 'QC', 'Packing'], currentStage: 1, atQc: true, nextStage: 'Packing', onHold: false, targetDate: '2026-12-30' }
  const board = (more: object) => ({ canMove: true, canMoveBack: false, columns: [{ key: 'qc', name: 'QC' }, { key: 'packing', name: 'Packing' }], cards: [{ ...card, ...more }] })
  api.getBoard.mockResolvedValue(board({}))
  const { client, user } = open('/board', { path: '/board', element: <BoardPage /> })
  await user.click(await screen.findByRole('button', { name: 'QC check' }))
  await user.type(screen.getByRole('textbox', { name: /^Note/ }), 'Polish the edge')
  await arrives(client, BOARD_KEY, board({ version: 2, ...change }))
  expect(screen.getByRole('textbox', { name: /^Note/ })).toHaveValue('Polish the edge')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

describe('Settings', () => {
  it('company: a typed phone stays when the logo is changed; two saves in a row each send the right version', async () => {
    const company = (more: object) => ({ name: 'Mostrar Pack', legalName: null, stateCode: '33', gstin: null, pan: null, address: { line1: null, line2: null, city: null, pinCode: null }, phone: null, email: null, website: null, logo: null, signature: null, version: 1, ...more })
    api.getCompany.mockResolvedValue(company({}))
    const { client, user } = open('/company', { path: '/company', element: <CompanySection /> })
    const phone = () => screen.findByRole('textbox', { name: 'Phone' })
    await user.type(await phone(), '9847012345')
    await arrives(client, COMPANY_KEY, company({ logo: { fileName: 'logo.png', updatedAtUtc: '2026-12-24T00:00:00Z' } })) // what the logo upload puts there
    expect(await phone()).toHaveValue('9847012345')
    api.saveCompany.mockImplementation(async (input: { version: number }) => ({ ...company({}), ...input, version: input.version + 1 }))
    await user.click(screen.getByRole('button', { name: /^Save/ }))
    await screen.findByText('Company saved')
    await waitFor(() => expect(client.getQueryData(COMPANY_KEY)).toMatchObject({ version: 2 }))
    expect(await phone()).toHaveValue('9847012345')
    await user.type(await phone(), '6')
    await user.click(screen.getByRole('button', { name: /^Save/ }))
    await waitFor(() => expect(api.saveCompany.mock.calls.map(([input]) => input.version)).toEqual([1, 2]))
  })

  it('the user box sends the version it was filled from', async () => {
    const person = (more: object) => ({ id: 3, fullName: 'Ravi', email: 'ravi@x.test', mobile: '9847012345', roleIds: [5], defaultBranchId: 1, allowedBranchIds: [], isActive: true, lastSignInAtUtc: null, version: 1, ...more })
    api.getUser.mockResolvedValue(person({}))
    api.updateUser.mockRejectedValue(stale())
    const { client, user } = open('/users', { path: '/users', element: <UsersSection /> })
    await user.click(await screen.findByRole('button', { name: 'Ravi' }))
    await user.type(await screen.findByRole('textbox', { name: /^(Full )?[Nn]ame/ }), ' K')
    const key = client.getQueryCache().getAll().find((q) => (q.state.data as { fullName?: string } | undefined)?.fullName)!.queryKey
    await arrives(client, key, person({ version: 2, mobile: '9999999999' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.updateUser).toHaveBeenCalledWith(3, expect.objectContaining({ version: 1 })))
  })

  it('roles: a newer copy of the role is not written over with the old rights', async () => {
    const role = (more: object) => ({ id: 5, name: 'Accounts', description: null, isFullAccess: false, isSystem: true, canEdit: true, canSeeCost: true, maxDiscountPercent: 0, poApprovalLimit: 0, grants: [], version: 1, ...more })
    api.getRole.mockResolvedValue(role({}))
    api.updateRole.mockRejectedValue(stale())
    const { client, user } = open('/roles', { path: '/roles', element: <RolesSection /> })
    const description = () => screen.findByRole('textbox', { name: 'Description' })
    await user.type(await description(), 'Bills')
    await arrives(client, [...ROLES_KEY, 'one', 5], role({ version: 2, canSeeCost: false }))
    await user.click(screen.getByRole('button', { name: 'Save permissions' }))
    await waitFor(() => expect(api.updateRole).toHaveBeenCalledWith(5, expect.objectContaining({ version: 1 })))
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /^See cost/ })).not.toBeChecked()) // nothing typed now: the newer copy
  })
})

it('no page shows a load error while it has data: every screen reads isLoadingError, never isError', () => {
  const files = import.meta.glob<string>('../**/*.tsx', { query: '?raw', import: 'default', eager: true })
  const wrong = Object.entries(files).filter(([path, text]) => !path.includes('.test.') && /\.isError\b|\bisError(?=[ ,:][^=]*\} = use)/.test(text.replaceAll('isLoadingError: isError', '')))
  expect(Object.keys(files).length).toBeGreaterThan(100)
  expect(wrong.map(([path]) => path)).toEqual([])
})
