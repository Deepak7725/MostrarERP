import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { draftKey, keepDraft, readDraft } from './designDraft'
import { toValues } from './siteDesignSchema'
import { SiteDesignFormPage } from './SiteDesignFormPage'
import { SITE_DESIGN_OPTIONS_KEY, siteDesignKey, type ShopDesign } from './siteDesignsApi'

// Task F.32: what happens to the work when Save does not simply work.

const api = vi.hoisted(() => ({ getSiteDesign: vi.fn(), updateSiteDesign: vi.fn(), createSiteDesign: vi.fn(), uploadPlanPicture: vi.fn(), newSiteDesignRevision: vi.fn(), getSiteDesignOptions: vi.fn() }))
vi.mock('./siteDesignsApi', async (real) => ({ ...(await real<typeof import('./siteDesignsApi')>()), ...api }))
vi.mock('../crm/leadsApi', async (real) => ({ ...(await real<typeof import('../crm/leadsApi')>()), getLead: async () => ({ id: 4, number: 'LD/0004', businessName: 'Sri Lakshmi' }) }))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('./scene/DesignViews', () => ({ DesignViews: () => <p>3D view</p> })) // no WebGL here
vi.mock('./plan/planFile', () => ({ isPdf: () => false, pdfPageCount: async () => 1, planPictureFrom: async () => ({ blob: new Blob(['x']), width: 100, height: 100 }) }))

const design = (more: Partial<ShopDesign> = {}) => ({
  id: 9, number: 'SD/0009', revision: 'A', customerId: null, leadId: 4, showroomId: null, floorName: 'Ground', assignedToId: 2, notes: null, status: 'Draft', themeId: null,
  floorColourId: null, ceilingColourId: null, wallColourId: null, wallThicknessMm: 230, floorTileMm: 0, floorBorderMm: 0, floorInlayMm: 0, floorAccentColourId: null,
  walls: [], freeUnits: [], revisions: [{ id: 9, revision: 'A', status: 'Draft', updatedAtUtc: '2026-12-23T05:00:00Z' }], updatedAtUtc: '2026-12-23T05:00:00Z',
  canEdit: true, canRevise: false, version: 1, planPicture: null, ...more,
}) as unknown as ShopDesign
const options = { people: [], statuses: [], canAssign: false, unitTypes: [], colours: [], themes: [], backdrops: [], props: [], propTypes: [], eyeHeightMm: 1600, baseTypes: [], trayTypes: [] }
const key = draftKey(2, 9, { customerId: null, leadId: 4 })

function open(path = '/site-designs/9/edit') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([
    { path: '/site-designs/new', element: <SiteDesignFormPage /> }, { path: '/site-designs/:id/edit', element: <SiteDesignFormPage /> }, { path: '*', element: <p>Elsewhere</p> },
  ], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return { client, router, user: userEvent.setup() }
}
const floor = () => screen.findByRole('textbox', { name: 'Floor' })
const typeMore = async (user: ReturnType<typeof userEvent.setup>) => user.type(await floor(), ' plus')

beforeEach(() => {
  localStorage.clear()
  Object.values(api).forEach((f) => f.mockReset())
  api.getSiteDesignOptions.mockResolvedValue(options)
  api.getSiteDesign.mockResolvedValue(design())
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => undefined
})
afterEach(() => vi.restoreAllMocks())

describe('the shop design editor when Save fails', () => {
  it('someone else saved meanwhile: Save mine puts the changes on the newer version', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    await typeMore(user)
    api.updateSiteDesign.mockRejectedValueOnce(new ApiError(409, {})).mockResolvedValue(design({ version: 6, floorName: 'Ground plus' }))
    api.getSiteDesign.mockResolvedValue(design({ version: 5, floorName: 'Theirs' }))
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await user.click(await screen.findByRole('button', { name: 'Save mine' }))
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalledTimes(2))
    expect(api.updateSiteDesign.mock.lastCall![1]).toMatchObject({ version: 5, floorName: 'Ground plus' })
    await waitFor(() => expect(readDraft(key)).toBeNull())
    expect(await floor()).toHaveValue('Ground plus')
  })

  it('someone else saved meanwhile: Use the newer one shows theirs', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    await typeMore(user)
    api.updateSiteDesign.mockRejectedValueOnce(new ApiError(409, {}))
    api.getSiteDesign.mockResolvedValue(design({ version: 5, floorName: 'Theirs' }))
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await user.click(await screen.findByRole('button', { name: 'Use the newer one' }))
    await waitFor(async () => expect(await floor()).toHaveValue('Theirs'))
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled()
  })

  it('locked meanwhile: the changes go on to a new revision', async () => {
    const { user, router } = open()
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    await typeMore(user)
    api.updateSiteDesign.mockRejectedValueOnce(new ApiError(422, { detail: 'Locked.' }))
    api.getSiteDesign.mockImplementation(async (id: number) => (id === 9 ? design({ version: 2, status: 'Quoted', canEdit: false, canRevise: true }) : design({ id: 10, revision: 'B' })))
    api.newSiteDesignRevision.mockResolvedValue(design({ id: 10, revision: 'B' }))
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await user.click(await screen.findByRole('button', { name: 'New revision with my changes' }))
    const back = await screen.findByRole('button', { name: 'Bring back' })
    expect(screen.queryByText(/saved again after that/)).toBeNull() // only the lock came between
    await user.click(back)
    expect(router.state.location.pathname).toBe('/site-designs/10/edit')
    expect(await floor()).toHaveValue('Ground plus')
    expect(readDraft(key)).toBeNull()
  })

  it('a refresh that fails leaves the editor open', async () => {
    const { user, client } = open()
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    await typeMore(user)
    api.getSiteDesign.mockRejectedValue(new Error('offline'))
    api.getSiteDesignOptions.mockRejectedValue(new Error('offline'))
    await act(async () => { await client.invalidateQueries({ queryKey: siteDesignKey(9) }); await client.invalidateQueries({ queryKey: SITE_DESIGN_OPTIONS_KEY }) })
    expect(client.getQueryState(siteDesignKey(9))!.status).toBe('error')
    await act(() => new Promise((r) => setTimeout(r, 50))) // let the page draw it
    expect(await floor()).toHaveValue('Ground plus')
  })

  it('a clean tab does not throw away the copy another tab kept', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    keepDraft(key, { at: '2026-12-23T06:00:00.000Z', version: 1, values: toValues(design(), null) })
    await user.type(await floor(), 'x{Backspace}')
    expect(readDraft(key)).not.toBeNull()
  })

  it('only the plan picture failed: the design is not made twice, and Save sends the picture again', async () => {
    const { user, router } = open('/site-designs/new?leadId=4')
    await screen.findByText('3D view')
    await user.type(await floor(), 'Ground')
    await user.click(screen.getByRole('tab', { name: 'Walls & openings' }))
    await user.upload(document.querySelector<HTMLInputElement>('input[type=file]')!, new File(['x'], 'plan.png', { type: 'image/png' }))
    await screen.findByText('Show plan picture')
    api.createSiteDesign.mockResolvedValue(design())
    api.updateSiteDesign.mockResolvedValue(design({ version: 2 }))
    api.uploadPlanPicture.mockRejectedValueOnce(new ApiError(0, { detail: 'No connection.' })).mockResolvedValue(design({ version: 3 }))
    await user.click(screen.getByRole('button', { name: 'Save shop design' }))
    expect(await screen.findByText(/The design is saved, but its plan picture was not sent/)).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.pathname).toBe('/site-designs/9/edit'))
    expect(screen.queryByText('Leave without saving?')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.uploadPlanPicture).toHaveBeenCalledTimes(2))
    expect(api.createSiteDesign).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByText(/was not sent/)).toBeNull())
  })
})
