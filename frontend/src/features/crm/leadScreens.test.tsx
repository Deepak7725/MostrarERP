import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { FollowUpDoneDialog } from './FollowUpDoneDialog'
import { LeadFormPage } from './LeadFormPage'
import { LeadPage } from './LeadPage'
import { LeadsPage } from './LeadsPage'
import type { Lead } from './leadsApi'

const crm = vi.hoisted(() => ({ getLead: vi.fn(), getLeadOptions: vi.fn(), getLeads: vi.fn(), exportLeads: vi.fn(), changeLeadStatus: vi.fn() }))
const designs = vi.hoisted(() => ({ getSiteDesigns: vi.fn() }))
vi.mock('./leadsApi', async (real) => ({ ...(await real<typeof import('./leadsApi')>()), ...crm, todayIst: () => '2026-12-30' }))
vi.mock('./followUpsApi', async (real) => ({ ...(await real<typeof import('./followUpsApi')>()), getFollowUpOptions: () => crm.getLeadOptions() }))
vi.mock('../site-designer/siteDesignsApi', async (real) => ({ ...(await real<typeof import('../site-designer/siteDesignsApi')>()), ...designs }))
const refused = vi.hoisted(() => new Set<string>())
vi.mock('../auth/permissions', async (real) => ({
  ...(await real<typeof import('../auth/permissions')>()), usePermission: (screen: string, action = 'view') => !refused.has(`${screen}.${action}`), useWho: () => () => 'Salesperson',
}))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2, fullName: 'Asha' }) }))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))

const lead = (more: Partial<Lead> = {}) => ({
  id: 4, number: 'LD/0004', sourceId: 1, source: 'Walk-in', businessName: 'Ruby Jewels', contactName: 'Raju', mobile: '9847012345', email: null, city: 'Coimbatore', stateCode: '33',
  assignedToId: 2, assignedTo: 'Asha', notes: null, status: 'RequirementTaken', lostReasonId: null, lostReason: null, nextFollowUpDate: null, createdAtUtc: '2026-12-01T05:00:00Z',
  createdBy: null, canEdit: true, canDelete: true, customerId: null, customerCode: null, customerName: null, canConvert: true, version: 1, ...more,
}) as Lead
const status = (key: string, isOpen = true) => ({ key, name: key, isOpen, canSetByHand: true })
const options = {
  sources: [{ id: 1, name: 'Walk-in' }], lostReasons: [], people: [{ id: 2, name: 'Asha' }], canAssign: true, followUpRequired: true, defaultStateCode: '33',
  statuses: [status('New'), status('Contacted'), status('RequirementTaken'), status('Lost', false)],
}

function open(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([
    { path: '/leads', element: <LeadsPage /> }, { path: '/leads/new', element: <LeadFormPage /> }, { path: '/leads/:id', element: <LeadPage /> },
    { path: '/dialog', element: <FollowUpDoneDialog lead={lead()} onClose={() => {}} /> }, { path: '*', element: <p>Elsewhere</p> },
  ], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return { router, user: userEvent.setup() }
}
const openMore = () => fireEvent.keyDown(screen.getByRole('button', { name: 'More' }), { key: 'Enter' })
const list = (items: object[]) => ({ items, total: items.length })

beforeEach(() => {
  localStorage.clear()
  refused.clear()
  ;[...Object.values(crm), ...Object.values(designs)].forEach((f) => f.mockReset())
  crm.getLeadOptions.mockResolvedValue(options)
  crm.getLead.mockResolvedValue(lead())
  crm.getLeads.mockResolvedValue(list([{ ...lead() }]))
  crm.exportLeads.mockResolvedValue(undefined)
  designs.getSiteDesigns.mockResolvedValue(list([]))
})
afterEach(() => vi.restoreAllMocks())

describe('the lead page', () => {
  it('waits for the designs before it names the next step, then opens the last saved one', async () => {
    let answer: (v: unknown) => void = () => {}
    designs.getSiteDesigns.mockReturnValue(new Promise((r) => { answer = r }))
    const { router, user } = open('/leads/4')
    expect(await screen.findByRole('button', { name: 'Next step' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'New quotation' })).toBeNull()
    answer(list([{ id: 9, number: 'SD/0009' }, { id: 8, number: 'SD/0008' }]))
    await user.click(await screen.findByRole('button', { name: 'Open design SD/0009' }))
    expect(router.state.location.pathname).toBe('/site-designs/9')
  })

  it('someone who may only look at the design waits for the salesperson, also while it is looked up', async () => {
    for (const right of ['design.site.create', 'design.site.edit', 'sales.quotation.create', 'crm.followup.edit']) refused.add(right)
    crm.getLead.mockResolvedValue(lead({ canConvert: false }))
    let answer: (v: unknown) => void = () => {}
    designs.getSiteDesigns.mockReturnValue(new Promise((r) => { answer = r }))
    open('/leads/4')
    expect(await screen.findByText('Waiting for Salesperson:')).toBeInTheDocument()
    answer(list([{ id: 9, number: 'SD/0009' }]))
    await waitFor(() => expect(designs.getSiteDesigns).toHaveBeenCalled())
    expect(screen.getByText(/finish the design, then make the quotation/)).toBeInTheDocument()
    expect(screen.queryByText('Next:')).toBeNull()
    expect(screen.queryByRole('button', { name: /Next step|Open design/ })).toBeNull()
  })

  it('shares its request with the Shop designs tab', async () => {
    let answer: (v: unknown) => void = () => {}
    designs.getSiteDesigns.mockReturnValue(new Promise((r) => { answer = r }))
    const { user } = open('/leads/4')
    await user.click(await screen.findByRole('tab', { name: 'Shop designs' }))
    answer(list([]))
    await screen.findByRole('button', { name: 'New quotation' })
    expect(designs.getSiteDesigns).toHaveBeenCalledOnce()
  })

  it('offers a quotation when the designs cannot be loaded', async () => {
    designs.getSiteDesigns.mockRejectedValue(new Error('down'))
    open('/leads/4')
    expect(await screen.findByRole('button', { name: 'New quotation' })).toBeEnabled()
  })

  it('a lost lead has no next step; the rest is under More', async () => {
    crm.getLead.mockResolvedValue(lead({ status: 'Lost', canDelete: false }))
    open('/leads/4')
    expect(await screen.findByRole('link', { name: 'WhatsApp Raju' })).toHaveAttribute('href', 'https://wa.me/919847012345')
    expect(screen.queryByRole('button', { name: /Follow-up done|New shop design|New quotation|Convert/ })).toBeNull()
    openMore()
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Edit', 'Change status', 'Convert to customer'])
    expect(designs.getSiteDesigns).not.toHaveBeenCalled()
  })

  it('opens Change status from More, and a quick date there clears the red message without saving', async () => {
    crm.getLead.mockResolvedValue(lead({ status: 'Lost' }))
    const { user } = open('/leads/4')
    await screen.findByRole('button', { name: 'More' })
    openMore()
    await user.click(screen.getByRole('menuitem', { name: 'Change status' }))
    const box = within(await screen.findByRole('dialog', { name: 'Change status' }))
    await user.selectOptions(box.getByRole('combobox', { name: /^New status/ }), 'Contacted')
    await user.click(box.getByRole('button', { name: 'Save' }))
    expect(box.getByText('Pick the next follow-up date.')).toBeInTheDocument()
    await user.click(box.getByRole('button', { name: 'Tomorrow' }))
    expect(box.getByLabelText(/^Next follow-up/)).toHaveValue('2026-12-31')
    expect(box.queryByText('Pick the next follow-up date.')).toBeNull()
    expect(crm.changeLeadStatus).not.toHaveBeenCalled()
  })
})

describe('quick follow-up dates', () => {
  it('fill the box in Follow-up done, over the end of the year', async () => {
    const { user } = open('/dialog')
    await user.click(await screen.findByRole('button', { name: '1 week' }))
    expect(screen.getByLabelText(/^Next follow-up/)).toHaveValue('2027-01-06')
    fireEvent.change(screen.getByLabelText(/^Next follow-up/), { target: { value: '2027-02-01' } })
    expect(screen.getByLabelText(/^Next follow-up/)).toHaveValue('2027-02-01')
  })

  it('fill the lead form, clear its red message and count as a change', async () => {
    const { user } = open('/leads/new')
    await user.click(await screen.findByRole('button', { name: 'Add lead' }))
    await waitFor(() => expect(screen.getByLabelText(/^Next follow-up/)).toBeInvalid())
    expect(screen.queryByText('Unsaved changes')).toBeNull()
    await user.click(screen.getByRole('button', { name: '3 days' }))
    expect(screen.getByLabelText(/^Next follow-up/)).toHaveValue('2027-01-02')
    expect(screen.getByLabelText(/^Next follow-up/)).toBeValid()
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
  })
})

describe('the leads list', () => {
  it('shows and exports the city with the showroom, also with the old City column hidden and sorted', async () => {
    localStorage.setItem('mostrar.list.crm.leads', JSON.stringify({ hidden: ['city'], sort: 'city' }))
    const { user } = open('/leads')
    expect(await screen.findByText('LD/0004 · Coimbatore')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'City' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Columns' })).toBeInTheDocument() // no "(6/6)"
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(crm.exportLeads.mock.calls[0][1]).toEqual(['number', 'businessName', 'city', 'status', 'contactName', 'mobile', 'source', 'assignedTo', 'nextFollowUpDate', 'createdAtUtc'])
  })
})
