import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { draftKey, keepDraft, ownKey } from '../site-designer/designDraft'
import { quotationDraftKey, readQuotationDraft } from './quotationDraft'
import { QuotationFormPage } from './QuotationFormPage'
import { QUOTATION_OPTIONS_KEY, quotationKey, type Quotation } from './quotationsApi'
import { newTypedLine, toValues } from './quotationSchema'

const api = vi.hoisted(() => ({ getQuotation: vi.fn(), createQuotation: vi.fn(), updateQuotation: vi.fn(), actOnQuotation: vi.fn(), getQuotationOptions: vi.fn(), previewQuotation: vi.fn() }))
const me = vi.hoisted(() => ({ id: 2 }))
vi.mock('./quotationsApi', async (real) => ({ ...(await real<typeof import('./quotationsApi')>()), ...api }))
vi.mock('../crm/leadsApi', async (real) => ({
  ...(await real<typeof import('../crm/leadsApi')>()),
  getLead: async (id: number) => ({ id, number: `LD/000${id}`, businessName: 'Sri Lakshmi', stateCode: '33', assignedToId: 2 }),
}))
vi.mock('../catalogue/productsApi', async (real) => ({ ...(await real<typeof import('../catalogue/productsApi')>()), getProductOptions: async () => ({ finishes: [], colours: [] }) }))
vi.mock('../auth/useSession', () => ({ useSession: () => me }))

const line = { description: 'Tray', quantity: 1, rate: 100, productVariantId: null, productId: null, photoId: null, unitId: 1, taxRateId: 1, discountPercent: 0 }
const quotation = (more: Partial<Quotation> = {}) => ({
  id: 3, number: 'QT/0003', versionNumber: 1, customerId: null, leadId: 4, showroomId: null, placeOfSupply: '33', quoteDate: '2026-12-20', validTill: '2027-01-10', assignedToId: 2,
  terms: null, notes: 'Call first', status: 'Draft', lines: [line], charges: [], canEdit: true, canRevise: false, version: 5,
  versions: [{ id: 3, versionNumber: 1, status: 'Draft', quoteDate: '2026-12-20', grandTotal: 118 }], ...more,
}) as unknown as Quotation
const options = {
  people: [], statuses: [], units: [{ id: 1, name: 'Nos', isActive: true }], taxRates: [{ id: 1, name: '18%', ratePercent: 18, isActive: true }], hsnCodes: [], canAssign: false, canApprove: false,
  maxDiscountPercent: null, validityDays: 15, defaultTerms: null, sellerStateCode: '33', extraCharges: [],
}
const lead = { customerId: null, leadId: 4 }
const key = quotationDraftKey(2, 3, lead)
const newLeadKey = quotationDraftKey(2, null, lead)
const copy = (more = {}) => ({ at: '2026-12-23T06:00:00.000Z', version: 5, values: { ...toValues(quotation(), { validTill: '', placeOfSupply: '33', terms: null, assignedToId: null }, []), notes: 'Older work' }, ...more })
const copies = () => Object.keys(localStorage).filter((k) => k.startsWith('mostrar.'))

function open(path = '/quotations/3/edit') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([
    { path: '/quotations/new', element: <QuotationFormPage /> }, { path: '/quotations/:id/edit', element: <QuotationFormPage /> }, { path: '*', element: <p>Elsewhere</p> },
  ], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return { client, router, user: userEvent.setup() }
}
type User = ReturnType<typeof userEvent.setup>
const notes = () => screen.findByRole('textbox', { name: 'Notes' })
const typeMore = async (user: User) => user.type(await notes(), ' plus')
const save = (user: User) => user.click(screen.getByRole('button', { name: 'Save' }))
const box = async (name = 'Unsaved changes found') => within(await screen.findByRole('dialog', { name }))
const settle = (ms = 50) => act(() => new Promise((r) => setTimeout(r, ms)))

beforeEach(() => {
  localStorage.clear()
  me.id = 2
  Object.values(api).forEach((f) => f.mockReset())
  api.getQuotationOptions.mockResolvedValue(options)
  api.getQuotation.mockResolvedValue(quotation())
  api.previewQuotation.mockRejectedValue(new Error('not needed here'))
  Element.prototype.hasPointerCapture = () => false // jsdom has none; a tap on a message asks
})
afterEach(() => vi.restoreAllMocks())

describe('a quotation keeps unsaved work on the device', () => {
  it('an untouched form keeps nothing; typing does, and it is offered and brought back', async () => {
    const { user } = open()
    await notes()
    await settle(600)
    expect(copies()).toEqual([])
    await typeMore(user)
    await waitFor(() => expect(readQuotationDraft(key)).toMatchObject({ version: 5, values: { notes: 'Call first plus' } }))
    cleanup()
    const again = open()
    const it = await box()
    expect(await notes().catch(() => null)).toBeNull() // behind the box; nothing came back by itself
    expect(it.queryByText(/saved again after that/)).toBeNull()
    expect(it.getByRole('button', { name: 'Bring back' })).toHaveFocus()
    await again.user.click(it.getByRole('button', { name: 'Bring back' }))
    expect(await notes()).toHaveValue('Call first plus')
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    expect(copies()).toHaveLength(1)
  })

  it('thrown away: the saved quotation stays and the copy is gone', async () => {
    keepDraft(key, copy())
    const { user } = open()
    await user.click((await box()).getByRole('button', { name: 'Throw away' }))
    expect(await notes()).toHaveValue('Call first')
    expect(copies()).toEqual([])
  })

  it('closing the box keeps the copy; saving other work leaves it alone', async () => {
    keepDraft(key, copy())
    const { user, router } = open()
    await user.click((await box()).getByRole('button', { name: 'Close' }))
    await typeMore(user)
    await waitFor(() => expect(copies()).toHaveLength(2))
    api.updateQuotation.mockResolvedValue(quotation({ version: 6 }))
    await save(user)
    await waitFor(() => expect(router.state.location.pathname).toBe('/quotations/3'))
    expect(copies()).toEqual([key])
  })

  it('stays after a failed save and goes after a good one', async () => {
    const { user, router } = open()
    await typeMore(user)
    await waitFor(() => expect(copies()).toHaveLength(1))
    api.updateQuotation.mockRejectedValueOnce(new ApiError(0, { detail: 'No connection.' })).mockResolvedValue(quotation({ version: 6 }))
    await save(user)
    expect(await screen.findByText('Not saved. Your changes are still here. No connection.')).toBeInTheDocument()
    expect(copies()).toHaveLength(1)
    await save(user)
    await waitFor(() => expect(router.state.location.pathname).toBe('/quotations/3'))
    expect(copies()).toEqual([])
  })

  it('a new quotation keeps its key: a lost answer, a closed page and saving again never make a second one', async () => {
    const first = open('/quotations/new?leadId=4')
    await first.user.type(await notes(), 'New work')
    await first.user.click(screen.getByRole('button', { name: 'Add typed line' }))
    await waitFor(() => expect(readQuotationDraft(newLeadKey)).toMatchObject({ values: { notes: 'New work' } }))
    const made = readQuotationDraft(newLeadKey)!
    expect(made.clientKey).toMatch(/^[0-9a-f-]{36}$/)
    cleanup()
    keepDraft(made.key, { ...made, values: { ...made.values, lines: toValues(quotation(), { validTill: '', placeOfSupply: '33', terms: null, assignedToId: null }, []).lines } })

    const again = open('/quotations/new?leadId=4')
    await again.user.click((await box()).getByRole('button', { name: 'Bring back' }))
    api.createQuotation.mockRejectedValueOnce(new ApiError(0, { detail: 'No connection.' })).mockResolvedValue(quotation())
    const press = () => again.user.click(screen.getByRole('button', { name: 'Save quotation' }))
    await press()
    await screen.findByText(/^Not saved/)
    await press()
    await waitFor(() => expect(again.router.state.location.pathname).toBe('/quotations/3'))
    expect(api.createQuotation.mock.calls.map(([input]) => input.clientKey)).toEqual([made.clientKey, made.clientKey])
  })

  it('Leave without saving throws it away', async () => {
    const { user } = open()
    await typeMore(user)
    await waitFor(() => expect(copies()).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Leave without saving' }))
    await screen.findByText('Elsewhere')
    expect(copies()).toEqual([])
  })

  it('says when the quotation was saved since, and saving uses the version now on the server', async () => {
    keepDraft(key, copy({ version: 4 }))
    const { user } = open()
    const it = await box()
    expect(it.getByText(/saved again after that/)).toBeInTheDocument()
    await user.click(it.getByRole('button', { name: 'Bring back' }))
    api.updateQuotation.mockResolvedValue(quotation({ version: 6 }))
    await save(user)
    await screen.findByText('Elsewhere')
    expect(api.updateQuotation.mock.lastCall![1]).toMatchObject({ version: 5, notes: 'Older work' })
  })

  it.each([
    ['not JSON', '{broken'],
    ['no values', '{"at":"2026-12-23T06:00:00.000Z","version":5}'],
    ['a bad date', JSON.stringify(copy({ at: 'yesterday' }))],
    ['a line without its boxes', JSON.stringify(copy({ values: { ...copy().values, lines: [{ description: 'Tray' }] } }))],
  ])('ignores a broken copy: %s', async (_, text) => {
    localStorage.setItem(key, text)
    open()
    expect(await notes()).toHaveValue('Call first')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('no room on the device: says so, and saving still works', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    const { user } = open()
    await typeMore(user)
    expect(await screen.findByText(/no room to keep a copy/)).toBeInTheDocument()
    api.updateQuotation.mockResolvedValue(quotation({ version: 6 }))
    await save(user)
    await screen.findByText('Elsewhere')
  })

  it('a failed or newer refresh in the background never replaces what was typed', async () => {
    const { user, client } = open()
    await typeMore(user)
    api.getQuotation.mockResolvedValue(quotation({ version: 6, notes: 'Theirs' }))
    await act(() => client.invalidateQueries({ queryKey: quotationKey(3) }))
    api.getQuotation.mockRejectedValue(new Error('offline'))
    api.getQuotationOptions.mockRejectedValue(new Error('offline'))
    await act(async () => { await client.invalidateQueries({ queryKey: quotationKey(3) }); await client.invalidateQueries({ queryKey: QUOTATION_OPTIONS_KEY }) })
    await settle()
    expect(await notes()).toHaveValue('Call first plus')
  })
})

describe('whose copy it is', () => {
  const half = { ...copy({ version: null }), values: { ...copy().values, lines: [{ ...newTypedLine(), quantity: '', description: 'Half typed' }] } }

  it('a new quotation: per lead or customer, half-typed rows too, and gone once made', async () => {
    keepDraft(ownKey(newLeadKey, 'closed-tab'), half)
    const other = open('/quotations/new?leadId=5')
    await notes()
    expect(screen.queryByRole('dialog')).toBeNull()
    cleanup()
    other.client.clear()
    const { user, router } = open('/quotations/new?leadId=4')
    await user.click((await box()).getByRole('button', { name: 'Bring back' }))
    expect(await screen.findByRole('textbox', { name: 'Line 1 description' })).toHaveValue('Half typed')
    await user.type(screen.getByRole('textbox', { name: 'Line 1 quantity' }), '2')
    await user.type(screen.getByRole('textbox', { name: 'Line 1 rate' }), '100')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Line 1 unit' }), 'Nos')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Line 1 GST' }), '18%')
    api.createQuotation.mockResolvedValue(quotation())
    await user.click(screen.getByRole('button', { name: 'Save quotation' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/quotations/3'))
    expect(copies()).toEqual([])
  })

  it('never another person’s, and never a shop design’s', async () => {
    keepDraft(key, copy())
    keepDraft(draftKey(3, 3, lead), copy())
    me.id = 3
    open()
    expect(await notes()).toHaveValue('Call first')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('someone else changed it meanwhile', () => {
  const start = async (status: number, now: Partial<Quotation>) => {
    const page = open()
    await typeMore(page.user)
    api.updateQuotation.mockRejectedValueOnce(new ApiError(status, { detail: 'Refused.' }))
    api.getQuotation.mockResolvedValue(quotation(now))
    await save(page.user)
    return page
  }

  it('saved: nothing is overwritten until Save mine', async () => {
    const { user } = await start(409, { version: 6, notes: 'Theirs' })
    const it = await box('This quotation was saved meanwhile')
    expect(api.updateQuotation).toHaveBeenCalledTimes(1)
    api.updateQuotation.mockResolvedValue(quotation({ version: 7 }))
    await user.click(it.getByRole('button', { name: 'Save mine' }))
    await screen.findByText('Elsewhere')
    expect(api.updateQuotation.mock.lastCall![1]).toMatchObject({ version: 6, notes: 'Call first plus' })
    expect(copies()).toEqual([])
  })

  it('saved: closing the box and leaving still asks; Use the newer one shows theirs', async () => {
    const { user } = await start(409, { version: 6, notes: 'Theirs' })
    await user.click((await box('This quotation was saved meanwhile')).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Stay on this page' }))
    api.updateQuotation.mockRejectedValueOnce(new ApiError(409, {}))
    await save(user)
    await user.click((await box('This quotation was saved meanwhile')).getByRole('button', { name: 'Use the newer one' }))
    await waitFor(async () => expect(await notes()).toHaveValue('Theirs'))
    expect(copies()).toEqual([])
  })

  it('sent: the changes go on to a new version, with a date it accepts', async () => {
    const { user, router } = await start(422, { version: 6, status: 'Sent', canEdit: false, canRevise: true, quoteDate: '2026-12-20' })
    const next = quotation({ id: 10, versionNumber: 2, version: 1, quoteDate: '2027-02-01', validTill: '2027-02-16' })
    api.actOnQuotation.mockResolvedValue(next)
    api.getQuotation.mockImplementation(async (id: number) => (id === 10 ? next : quotation({ version: 7, status: 'Revised', canEdit: false })))
    await user.click(await screen.findByRole('button', { name: 'New version with my changes' }))
    const it = await box()
    expect(it.queryByText(/saved again after that/)).toBeNull() // only the sending came between
    await user.click(it.getByRole('button', { name: 'Bring back' }))
    expect(api.actOnQuotation).toHaveBeenCalledWith(3, 'revise', 6)
    expect(router.state.location.pathname).toBe('/quotations/10/edit')
    expect(await notes()).toHaveValue('Call first plus')
    expect(screen.getByLabelText(/Valid till/)).toHaveValue('2027-02-16')
    expect(readQuotationDraft(key)).toBeNull()
  })

  it('revised already: the changes go to the newest version, with a warning', async () => {
    keepDraft(key, copy())
    const versions = [...quotation().versions, { id: 10, versionNumber: 2, status: 'Draft', quoteDate: '2026-12-22', grandTotal: 118 }] as Quotation['versions']
    api.getQuotation.mockImplementation(async (id: number) => (id === 10 ? quotation({ id: 10, versionNumber: 2, versions }) : quotation({ status: 'Revised', canEdit: false, versions })))
    const { user, router } = open()
    await user.click(await screen.findByRole('button', { name: 'Take my changes to v2' }))
    expect((await box()).getByText(/saved again after that/)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/quotations/10/edit')
    expect(api.actOnQuotation).not.toHaveBeenCalled()
  })

  it('waiting for approval: no promise it cannot keep, but a way out', async () => {
    keepDraft(key, copy())
    api.getQuotation.mockResolvedValue(quotation({ status: 'PendingApproval', canEdit: false }))
    const { user } = open()
    expect(await screen.findByText(/not saved, but they are kept on this device/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /with my changes|Take my changes/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Throw my changes away' }))
    expect(copies()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Open QT/0003 · v1' }))
    await screen.findByText('Elsewhere')
  })
})
