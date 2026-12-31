import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { draftKey, keepDraft, ownKey, readDraft } from './designDraft'
import { newUnit, toValues } from './siteDesignSchema'
import { SiteDesignFormPage } from './SiteDesignFormPage'
import { SITE_DESIGN_OPTIONS_KEY, siteDesignKey, type ShopDesign, type UnitTypeOption } from './siteDesignsApi'

// Task F.32: what happens to the work when Save does not simply work.

const api = vi.hoisted(() => ({ getSiteDesign: vi.fn(), updateSiteDesign: vi.fn(), createSiteDesign: vi.fn(), newSiteDesignRevision: vi.fn(), getSiteDesignOptions: vi.fn(), getCustomer: vi.fn() }))
vi.mock('./siteDesignsApi', async (real) => ({ ...(await real<typeof import('./siteDesignsApi')>()), ...api }))
vi.mock('../crm/leadsApi', async (real) => ({ ...(await real<typeof import('../crm/leadsApi')>()), getLead: async () => ({ id: 4, number: 'LD/0004', businessName: 'Sri Lakshmi' }) }))
vi.mock('../crm/customersApi', async (real) => ({ ...(await real<typeof import('../crm/customersApi')>()), getCustomer: api.getCustomer }))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('./scene/DesignViews', () => ({ // no WebGL here
  DesignViews: ({ plan, show3d, alone, onAlone, onPick, pickedUnit, unitMoves, shop, onPlacements, history, onWall }: { history?: { undo: boolean; redo: boolean; onUndo: () => void; onRedo: () => void }; onWall?: (wall: number) => void; shop: { walls: { units: { placements: object[] }[] }[] }; onPlacements: (wall: number, unit: number, next: object[]) => void; pickedUnit?: string | null; unitMoves?: { listed?: number }; plan: ReactNode; show3d: number; alone: boolean; onAlone: (alone: boolean) => void; onPick: (unit: string, thing: object) => void }) => (
    <>
      <p>3D view</p>
      <p>Asked for 3D: {show3d}{alone ? ', alone' : ''}</p>
      <p>Picked: {pickedUnit ?? 'none'}, from a list {unitMoves?.listed} times</p>
      <button type="button" onClick={() => onPick('walls.0.units.2', null as never)}>Tap the third unit in 3D</button>
      <button type="button" onClick={() => onPlacements(0, 0, shop.walls[0]!.units[0]!.placements.slice(1))}>Remove the first row on the elevation</button>
      <button type="button" onClick={() => onAlone(true)}>Only the picture</button>
      <button type="button" onClick={() => onPick('walls.0.units.0', { unit: 'walls.0.units.0', tray: 0 })}>Tap a tray in 3D</button>
      <button type="button" disabled={!history?.undo} onClick={history?.onUndo}>Step back</button>
      <button type="button" disabled={!history?.redo} onClick={history?.onRedo}>Step forward</button>
      <button type="button" onClick={() => onWall?.(1)}>Tap the second wall in 3D</button>
      {plan}
    </>
  ),
}))
vi.mock('./scene/UnitPreviewBox', async (real) => ({ ...(await real<typeof import('./scene/UnitPreviewBox')>()), WithShopPreview: () => null }))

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
const swapFor = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
  await user.click(screen.getByRole('button', { name: 'Swap for' }))
  await user.click(within(await screen.findByRole('dialog', { name: 'Swap for' })).getByRole('button', { name }))
}
const typeMore = async (user: ReturnType<typeof userEvent.setup>) => user.type(await floor(), ' plus')

beforeEach(() => {
  localStorage.clear()
  Object.values(api).forEach((f) => f.mockReset())
  api.getSiteDesignOptions.mockResolvedValue(options)
  api.getSiteDesign.mockResolvedValue(design())
  Element.prototype.hasPointerCapture = () => false // jsdom has none; a tap on a message asks
  Object.assign(SVGElement.prototype, { getScreenCTM: () => null }) // jsdom draws nothing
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

  it('someone else changed the customer meanwhile: Save mine keeps the new customer and showroom, and the box stays while they load', async () => {
    const { client, user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    await typeMore(user)
    const theirs = design({ version: 5, leadId: null, customerId: 8, showroomId: 3 })
    api.getCustomer.mockReturnValue(new Promise(() => {}))
    api.updateSiteDesign.mockRejectedValueOnce(new ApiError(409, {})).mockResolvedValue({ ...theirs, version: 6, floorName: 'Ground plus' })
    api.getSiteDesign.mockResolvedValue(theirs)
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await screen.findByRole('button', { name: 'Save mine' })
    await act(async () => { client.setQueryData(siteDesignKey(9), theirs); await new Promise((r) => setTimeout(r, 20)) }) // the refresh a refused save starts
    await user.click(screen.getByRole('button', { name: 'Save mine' }))
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalledTimes(2))
    expect(api.updateSiteDesign.mock.lastCall![1]).toMatchObject({ version: 5, floorName: 'Ground plus', customerId: 8, leadId: null, showroomId: 3 })
    await typeMore(user) // still loading the customer: the next Save must not send the old lead either
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalledTimes(3))
    expect(api.updateSiteDesign.mock.lastCall![1]).toMatchObject({ version: 6, customerId: 8, leadId: null, showroomId: 3 })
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

  it('a new design saved again after the answer was lost carries the same key, also after Bring back (task F.33)', async () => {
    const { user } = open('/site-designs/new?leadId=4')
    await user.type(await floor(), 'Ground')
    api.createSiteDesign.mockRejectedValue(new ApiError(0, { detail: 'No connection.' }))
    await user.click(screen.getByRole('button', { name: 'Save shop design' }))
    await screen.findByText(/No connection/)
    const sent = api.createSiteDesign.mock.lastCall![0].clientKey
    expect(sent).toMatch(/^[0-9a-f-]{36}$/)
    await waitFor(() => expect(readDraft(draftKey(2, null, { customerId: null, leadId: 4 }))?.clientKey).toBe(sent))
    cleanup() // the browser was closed
    const again = open('/site-designs/new?leadId=4')
    await again.user.click(await screen.findByRole('button', { name: 'Bring back' }))
    await again.user.click(screen.getByRole('button', { name: 'Save shop design' }))
    await waitFor(() => expect(api.createSiteDesign).toHaveBeenCalledTimes(2))
    expect(api.createSiteDesign.mock.lastCall![0].clientKey).toBe(sent)
  })

  it('throwing one tab\'s copy away offers the other tab\'s (task F.33)', async () => {
    const values = toValues(design(), null)
    keepDraft(ownKey(key, 'a'), { at: '2026-12-23T06:00:00.000Z', version: 1, values: { ...values, floorName: 'Tab A' } })
    keepDraft(ownKey(key, 'b'), { at: '2026-12-23T07:00:00.000Z', version: 1, values: { ...values, floorName: 'Tab B' } })
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: 'Throw away' }))
    await user.click(await screen.findByRole('button', { name: 'Bring back' }))
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    expect(await floor()).toHaveValue('Tab A')
  })

  it('locked meanwhile and no room on the device: the editor stays open with the changes (task F.33)', async () => {
    const { user, client } = open()
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    await typeMore(user)
    await screen.findByText(/no room to keep a copy/)
    await act(async () => { client.setQueryData(siteDesignKey(9), design({ version: 2, status: 'Quoted', canEdit: false })) })
    await act(() => new Promise((r) => setTimeout(r, 50))) // let the page draw it
    expect(await floor()).toHaveValue('Ground plus')
    full.mockRestore()
  })

  it.each([
    ['as it came', undefined],
    ['as it came, with an old unsaved copy that has another', { mmPerPx: 9, xMm: 0, yMm: 0, angleDegrees: 0, shown: false }],
    ['as it came, with an old unsaved copy that has none', null],
  ])('a saved plan picture is sent back %s: the server deletes it when it is left out', async (_, inCopy) => {
    const planPicture = { mmPerPx: 2.5, xMm: 10, yMm: -20, angleDegrees: 90, shown: true }
    const saved = design({ planPicture })
    api.getSiteDesign.mockResolvedValue(saved)
    api.updateSiteDesign.mockResolvedValue({ ...saved, version: 2 })
    if (inCopy !== undefined) keepDraft(ownKey(key, 'old'), { at: '2026-12-23T06:00:00.000Z', version: 1, values: { ...toValues(saved, null), planPicture: inCopy } })
    const { user } = open()
    if (inCopy !== undefined) await user.click(await screen.findByRole('button', { name: 'Bring back' }))
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    await typeMore(user)
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalledTimes(1))
    expect(api.updateSiteDesign.mock.lastCall![1]).toMatchObject({ floorName: 'Ground plus', planPicture })
  })
})

describe('closing "Unsaved changes found" keeps the copy for later', () => {
  const old = ownKey(key, 'closed-tab')
  const oldCopy = (more = {}) => ({ at: '2026-12-23T06:00:00.000Z', version: 1, values: { ...toValues(design(), null), floorName: 'Older work' }, ...more })
  const box = () => screen.findByRole('dialog', { name: 'Unsaved changes found' })
  const later = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(within(await box()).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    if (screen.getByRole('tab', { name: 'Shop' }).ariaSelected !== 'true') await user.click(screen.getByRole('tab', { name: 'Shop' }))
  }
  const hideTab = () => {
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    state.mockRestore()
  }
  const copies = () => Object.keys(localStorage).filter((k) => k.startsWith('mostrar.design-draft.'))

  it.each(['X', 'Esc'])('%s shows the saved design and the copy is offered again on opening it', async (way) => {
    keepDraft(old, oldCopy())
    const { user } = open()
    if (way === 'X') await later(user)
    else {
      await box()
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      await user.click(screen.getByRole('tab', { name: 'Shop' }))
    }
    expect(await floor()).toHaveValue('Ground')
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled()
    cleanup()
    const again = open()
    await again.user.click(within(await box()).getByRole('button', { name: 'Bring back' }))
    await again.user.click(await screen.findByRole('tab', { name: 'Shop' }))
    expect(await floor()).toHaveValue('Older work')
  })

  it('editing, hiding the tab and saving afterwards leave it alone; then it comes with a warning and no main button', async () => {
    keepDraft(old, oldCopy())
    const { user } = open()
    await later(user)
    await typeMore(user)
    hideTab()
    expect(copies()).toHaveLength(2) // the new work has its own copy
    expect(readDraft(old)).toMatchObject(oldCopy())
    api.updateSiteDesign.mockResolvedValue(design({ version: 2, floorName: 'Ground plus' }))
    api.getSiteDesign.mockResolvedValue(design({ version: 2, floorName: 'Ground plus' }))
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(copies()).toEqual([old]))
    cleanup()
    open()
    const again = within(await box())
    expect(again.getByText(/saved again after that/)).toBeInTheDocument()
    expect(again.getByRole('button', { name: 'Bring back' }).className).toMatch(/secondary/)
    expect(again.getByRole('button', { name: 'Throw away' }).className).toMatch(/secondary/)
  })

  it('not saved since: Bring back is the main button', async () => {
    keepDraft(old, oldCopy())
    open()
    const it = within(await box())
    expect(it.getByRole('button', { name: 'Bring back' }).className).toMatch(/primary/)
    expect(it.getByRole('button', { name: 'Bring back' })).toHaveFocus() // Enter must never throw the work away
    expect(it.getByText(/keeps these changes for later/)).toBeInTheDocument()
  })

  it('two copies: Enter twice on Throw away never takes the second one too', async () => {
    keepDraft(old, oldCopy())
    keepDraft(ownKey(key, 'newer'), oldCopy({ at: '2026-12-23T07:00:00.000Z' }))
    const { user } = open()
    within(await box()).getByRole('button', { name: 'Throw away' }).focus()
    await user.keyboard('{Enter}')
    expect(copies()).toEqual([old])
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Bring back' })).toHaveFocus())
  })

  it('Leave without saving throws away only the new changes', async () => {
    keepDraft(old, oldCopy())
    const { user } = open()
    await later(user)
    await typeMore(user)
    hideTab()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Leave without saving' }))
    await screen.findByText('Elsewhere')
    expect(copies()).toEqual([old])
  })

  it('a new design saved afterwards leaves the older new design of that lead alone', async () => {
    const lead = ownKey(draftKey(2, null, { customerId: null, leadId: 4 }), 'closed-tab')
    keepDraft(lead, oldCopy({ version: null, clientKey: 'older' }))
    const { user, router } = open('/site-designs/new?leadId=4')
    await later(user)
    await user.type(await floor(), 'Ground')
    hideTab()
    api.createSiteDesign.mockResolvedValue(design())
    await user.click(screen.getByRole('button', { name: 'Save shop design' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/site-designs/9/edit'))
    expect(api.createSiteDesign.mock.lastCall![0].clientKey).not.toBe('older')
    expect(copies()).toEqual([lead])
    cleanup()
    open('/site-designs/new?leadId=4')
    await box()
  })

  it('a full device and several copies: every one stays', async () => {
    keepDraft(old, oldCopy())
    keepDraft(key, oldCopy({ at: '2026-12-23T07:00:00.000Z' }))
    const { user } = open()
    await later(user)
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    await typeMore(user)
    await screen.findByText(/no room to keep a copy/)
    full.mockRestore()
    expect(copies().sort()).toEqual([key, old].sort())
  })
})

describe('Anyone can design (task F.53)', () => {
  const shelf = { id: 3, name: 'Shelf', widthMm: 900, heightMm: 2100, depthMm: 300, baseHeightMm: 100, glassHeightMm: 0, shelfHeights: [], planColour: '#ccc', isActive: true, glass: 'Front', shape: 'Flat', fromFloorMm: null } as unknown as UnitTypeOption
  const units = () => screen.queryAllByRole('button', { name: /^Edit S\d+$/ }).length

  it('Make my shop furnishes an empty design without a word typed; the arrows take it back and bring it again', async () => {
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [shelf] })
    const { user } = open('/site-designs/new?leadId=4')
    await user.click((await screen.findAllByRole('button', { name: 'Make my shop' }))[0]!)
    await user.click(within(await screen.findByRole('dialog', { name: 'Make my shop' })).getByRole('button', { name: 'Use this shop' }))
    await waitFor(() => expect(units()).toBeGreaterThan(5))
    expect(screen.getByRole('tab', { name: 'Units' })).toHaveAttribute('aria-selected', 'true')
    const made = units()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Step back' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Step back' }))
    await waitFor(() => expect(units()).toBe(0))
    expect(screen.getByRole('button', { name: 'Step back' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Step forward' }))
    await waitFor(() => expect(units()).toBe(made))
  })

  it('on a design with units it replaces them, and the message brings them back', async () => {
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [shelf] })
    const mine = { ...newUnit(shelf, 'S77', { fromLeftMm: 500 }), id: 1, shelfHeights: [] }
    const wall = (id: number, name: string, u: object[] = []) => ({ id, name, lengthMm: 4000, heightMm: 2700, cornerDegrees: 90, openings: [], units: u, colourId: null })
    api.getSiteDesign.mockResolvedValue(design({ walls: [wall(1, 'Back', [mine]), wall(2, 'Right'), wall(3, 'Front'), wall(4, 'Left')] as never }))
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Units' }))
    await user.click(await screen.findByRole('button', { name: 'Make my shop' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Make my shop' })).getByRole('button', { name: 'Use this shop' }))
    await waitFor(() => expect(units()).toBeGreaterThan(1))
    expect(screen.queryByRole('button', { name: 'Edit S77' })).toBeNull()
    expect(screen.getByText('1 unit replaced')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: 'Edit S77' })).toBeInTheDocument()
    expect(units()).toBe(1)
  })

  it('a wall tapped in 3D opens Units; what was typed is one step back, also after Save', async () => {
    const saved = design({ floorName: 'Ground plus', version: 2 })
    api.updateSiteDesign.mockResolvedValue(saved)
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Shop' }))
    await typeMore(user)
    api.getSiteDesign.mockResolvedValue(saved)
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled())
    await user.click(screen.getByRole('button', { name: 'Step back' }))
    expect(await floor()).toHaveValue('Ground')
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Tap the second wall in 3D' }))
    expect(screen.getByRole('tab', { name: 'Units' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('Start from a template on the empty plan', () => {
  it('opens the box from any tab and the room is drawn', async () => {
    const { user } = open('/site-designs/new?leadId=4')
    expect(await floor()).toHaveValue('Ground floor') // task F.40
    await user.click(screen.getByRole('button', { name: 'Only the picture' }))
    await user.click(await screen.findByRole('button', { name: 'Start from a template' })) // on the Shop tab
    await user.click(within(await screen.findByRole('dialog', { name: 'Start from a template' })).getByRole('button', { name: 'Draw walls' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText(/Add the walls to see the plan/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Start from a template' })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Units' })).toHaveAttribute('aria-selected', 'true') // task F.40
    expect(screen.getByText('Next: tap Make my shop. Or put units on each wall yourself below.')).toBeInTheDocument()
    expect(screen.getByText('Asked for 3D: 1')).toBeInTheDocument() // and the boxes are back
    await user.click(screen.getByRole('tab', { name: 'Walls & openings' }))
    expect(screen.getAllByRole('textbox', { name: 'Wall name' }).length).toBeGreaterThan(2)
  })
})

describe('the shop design editor with units (task F.33)', () => {
  const type = { id: 1, name: 'Shelf', widthMm: 1000, heightMm: 2100, depthMm: 450, baseHeightMm: 100, glassHeightMm: 0, shelfHeights: [], planColour: '#ccc', isActive: true, glass: 'Front', shape: 'Flat', fromFloorMm: null } as unknown as UnitTypeOption
  const tray = { id: 1, shelf: 0, count: 1, padType: 'RingSlot', widthMm: 200, depthMm: 150, heightMm: 30, rows: 1, columns: 1, onBase: 0, colourId: null, padColourId: null, trayTypeId: null, rate: 100, standing: false, fromLeftMm: null, fromFrontMm: null }
  const unit = (id: number, code: string, fromLeftMm: number, more = {}) => ({ ...newUnit(type, code, { fromLeftMm }), id, shelfHeights: [], ...more })
  const wall = (id: number, name: string, units: object[] = []) => ({ id, name, lengthMm: 3500, heightMm: 2400, cornerDegrees: 90, openings: [], units, colourId: null })
  const room = (units: object[]) => design({ walls: [wall(1, 'Back', units), wall(2, 'Right'), wall(3, 'Front'), wall(4, 'Left')] as never })
  const row = () => [unit(1, 'S1', 0), unit(2, 'S2', 1000), unit(3, 'S3', 2000)]
  const start = async (units: object[], tab: string) => {
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [type] })
    api.getSiteDesign.mockResolvedValue(room(units))
    const opened = open()
    await opened.user.click(await screen.findByRole('tab', { name: tab }))
    return opened
  }
  const save = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Save draft' }))
  const sentUnits = () => api.updateSiteDesign.mock.lastCall![1].walls[0].units as { code: string; fromLeftMm: number; widthMm: number }[]

  it('a newer version without the unit that is open closes its box for good', async () => {
    const { user, client } = await start(row(), 'Units')
    await user.click(await screen.findByRole('button', { name: 'Edit S3' }))
    await screen.findByRole('dialog')
    const refreshed = (units: object[], version: number) => act(async () => {
      client.setQueryData(siteDesignKey(9), { ...room(units), version })
      await new Promise((r) => setTimeout(r, 30))
    })
    await refreshed(row().slice(0, 2), 2)
    await refreshed(row(), 3)
    expect(await screen.findByRole('button', { name: 'Edit S3' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // Task F.44: free-standing units find their own spot.
  const counter = { ...type, id: 2, name: 'Counter', widthMm: 1200, heightMm: 1000, depthMm: 600, baseHeightMm: 900, glassHeightMm: 100, glass: 'Box' } as UnitTypeOption
  const drawers = { ...counter, id: 3, name: 'Drawer unit', glassHeightMm: 0, drawerCount: 3 } as UnitTypeOption
  const floorUnit = (xMm: number, yMm: number) => ({ ...newUnit(counter, 'C1', { xMm, yMm }), id: 1, shelfHeights: [] })
  const startFloor = async (walls: [number, number][], freeUnits: object[] = []) => {
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [type, counter, drawers] })
    const shop = design({ walls: walls.map(([lengthMm, cornerDegrees], i) => ({ ...wall(i + 1, 'ABCDEF'[i]!), lengthMm, cornerDegrees })) as never, freeUnits: freeUnits as never })
    api.getSiteDesign.mockResolvedValue(shop)
    api.updateSiteDesign.mockResolvedValue(shop)
    const opened = open()
    await opened.user.click(await screen.findByRole('tab', { name: 'Units' }))
    return opened
  }
  const checked = () => act(() => new Promise((r) => setTimeout(r, 20))) // the stick-out check has run
  const sentFloor = async (user: ReturnType<typeof userEvent.setup>) => {
    await save(user)
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalled())
    return (api.updateSiteDesign.mock.lastCall![1].freeUnits as { code: string; xMm: number; yMm: number }[]).map((u) => [u.code, u.xMm, u.yMm])
  }
  const square: [number, number][] = [[4000, 90], [4000, 90], [4000, 90], [4000, 90]]

  it('+ Counter finds a free spot in an L-shaped shop, whose middle is on the inner corner, then makes a row', async () => {
    const { user } = await startFloor([[6000, 90], [3000, 90], [3000, 270], [3000, 90], [3000, 90], [6000, 90]])
    for (const code of ['C1', 'C2']) {
      await user.click(await screen.findByRole('button', { name: 'Counter' }))
      await checked()
      expect(screen.queryByText(/it would stick out/)).toBeNull()
      expect(screen.getByRole('button', { name: `Edit ${code}` })).toBeInTheDocument()
    }
    const [one, two] = await sentFloor(user)
    expect([Math.abs(Number(two![1]) - Number(one![1])), two![2]]).toEqual([1200, one![2]]) // sides touch
  })

  it('+ Counter says there is no room and adds nothing', async () => {
    const { user } = await startFloor([[1000, 90], [1000, 90], [1000, 90], [1000, 90]])
    await user.click(await screen.findByRole('button', { name: 'Counter' }))
    await checked()
    expect(screen.getByText('No room for a new Counter')).toBeInTheDocument()
    expect(screen.queryByText(/it would stick out/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Edit C1' })).toBeNull()
  })

  it('a copy of a counter against a wall stays in the shop', async () => {
    const { user } = await startFloor(square, [floorUnit(3400, 2000)])
    await user.click(await screen.findByRole('button', { name: 'Duplicate C1' }))
    await checked()
    expect(await sentFloor(user)).toEqual([['C1', 3400, 2000], ['C2', 2200, 2000]])
  })

  it('a copy of a counter goes to the nearest free spot when its four sides are taken (task F.49)', async () => {
    const at = (code: string, x: number, y: number) => ({ ...floorUnit(x, y), code })
    const { user } = await startFloor([[8000, 90], [8000, 90], [8000, 90], [8000, 90]], [at('C1', 4000, 4000), at('C2', 5200, 4000), at('C3', 2800, 4000), at('C4', 4000, 4600), at('C5', 4000, 3400)])
    await user.click(await screen.findByRole('button', { name: 'Duplicate C1' }))
    await checked()
    expect(screen.getByText('Copy C6 of C1 added in the nearest free spot')).toBeInTheDocument()
    expect((await sentFloor(user)).find(([code]) => code === 'C6')).toEqual(['C6', 4000, 2800])
  })

  it('+ Shelf in a gap too small for it makes a narrower one; then the wall is full and its buttons are grey (task F.53)', async () => {
    const { user } = await start([...row()], 'Units')
    await user.click((await screen.findAllByRole('button', { name: 'Shelf' }))[0]!)
    await checked()
    expect(screen.queryByText(/it would stick out/)).toBeNull()
    expect(screen.getByText('S4 made 500 mm wide, to fit')).toBeInTheDocument()
    expect((await screen.findAllByRole('button', { name: 'Shelf' }))[0]).toBeDisabled()
    expect(screen.getByText('This wall is full.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit S4' })).toBeInTheDocument()
  })

  it('+ Shelf and Fill wall go round a counter that stands close to the wall (task F.49)', async () => {
    const { user } = await startFloor(square, [floorUnit(1400, 350)]) // over 800–2000 of wall A
    await user.click((await screen.findAllByRole('button', { name: 'Shelf' }))[0]!)
    await checked()
    expect(screen.getByText(/from 2,000 mm/)).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Fill wall' })[0]!)
    const box = within(await screen.findByRole('dialog'))
    await user.click(box.getByRole('button', { name: 'Fill wall' }))
    await checked()
    expect(screen.queryByText(/it would stick out/)).toBeNull()
    expect(screen.getByText(/from 2,000 mm/)).toBeInTheDocument()
  })

  it('a drawer unit goes behind its counter, or inside the shop when the counter is against the wall', async () => {
    const { user } = await startFloor(square, [floorUnit(2000, 300)])
    await user.click(await screen.findByRole('button', { name: 'Drawer unit' }))
    await checked()
    const [, drawer] = await sentFloor(user)
    expect(Number(drawer![2])).toBeGreaterThan(300)
  })

  it('widening a unit moves the rest of its row along instead of being refused', async () => {
    const { user } = await start(row(), 'Units')
    await user.click(await screen.findByRole('button', { name: 'Edit S1' }))
    const width = await screen.findByRole('textbox', { name: /^Width/ })
    await user.clear(width)
    await user.type(width, '1200')
    await user.tab()
    await act(() => new Promise((r) => setTimeout(r, 20))) // the stick-out check has run
    expect(screen.queryByText(/it would stick out/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    api.updateSiteDesign.mockResolvedValue(room(row()))
    await save(user)
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalled())
    expect(sentUnits().map((u) => [u.widthMm, u.fromLeftMm])).toEqual([[1200, 0], [1000, 1200], [1000, 2200]])
  })

  const look = (shelf: number, more: object) => ({ shelf, backPanel: 'None', backColourId: null, backdropId: null, lit: null, depthMm: null, ...more })
  const fill = async (user: ReturnType<typeof userEvent.setup>, name: RegExp, text: string) => {
    const box = await screen.findByRole('textbox', { name })
    await user.clear(box)
    if (text) await user.type(box, text)
    await user.tab()
  }
  it('a joined counter that loses a shelf or gets less deep: its look follows, the message says so, and it saves', async () => {
    const { user } = await start([unit(1, 'S1', 0, { shelfHeights: [600, 1200], shelfLooks: [look(1, { depthMm: 400 }), look(2, { backPanel: 'Fluted' })], nicheMerges: null })], 'Units')
    await user.click(await screen.findByRole('button', { name: 'Edit S1' }))
    await user.click(screen.getByText('More options'))
    await fill(user, /^Shelf heights/, '600')
    await fill(user, /^Depth/, '300')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByText(/Shelf 1 is now as deep as the unit\. Shelf 2 is gone, and its standing panel with it\./)).toBeInTheDocument()
    api.updateSiteDesign.mockResolvedValue(room(row()))
    await save(user)
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalled())
    expect(sentUnits()[0]).toMatchObject({ depthMm: 300, shelfHeights: [600], shelfLooks: [look(1, {})] })
  })

  it('the boxes of a joined niche counter are not renumbered here; a plain niche and an older panel stay free', async () => {
    const hung = { shelfHeights: [], baseHeightMm: 0, fromFloorMm: 600, heightMm: 1000 }
    const things = { placements: [{ id: 1, propId: 7, shelf: 2, board: 0, quantity: 1, positions: null, bodyColourId: null, metalColourId: null }] }
    const { user } = await start([
      unit(1, 'S1', 0, { ...hung, ...things, nichesAcross: 2, nichesDown: 2, nicheMerges: [] }),
      unit(2, 'S2', 1000, { ...hung, nicheMerges: [] }),
      unit(3, 'S3', 2000, { ...hung, nichesAcross: 2, nichesDown: 2, nicheMerges: null }),
    ], 'Units')
    for (const [code, locked] of [['S1', true], ['S2', false], ['S3', false]] as const) {
      await user.click(await screen.findByRole('button', { name: `Edit ${code}` }))
      await user.click(screen.getByText('More options'))
      for (const name of [/^Openings across/, /^Openings down/, /^Shape/]) {
        const box = screen.getByRole('combobox', { name })
        if (locked) expect(box).toBeDisabled()
        else expect(box).toBeEnabled()
      }
      expect(screen.queryAllByText(/Change the boxes in the counter/).length > 0).toBe(locked)
      await user.click(screen.getByRole('button', { name: 'Done' }))
    }
    await user.click(screen.getByRole('tab', { name: 'Shop' }))
    await typeMore(user)
    api.updateSiteDesign.mockResolvedValue(room(row()))
    await save(user)
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalled())
    expect(sentUnits().map((u) => { const { nichesAcross, nichesDown, topShape, nicheMerges } = u as unknown as Record<string, unknown>; return [nichesAcross, nichesDown, topShape, nicheMerges] }))
      .toEqual([[2, 2, 'Flat', []], [1, 1, 'Flat', []], [2, 2, 'Flat', null]])
  })

  it('still refuses a width that pushes the row past the wall, and puts the whole row back', async () => {
    const { user } = await start(row(), 'Units')
    await user.click(await screen.findByRole('button', { name: 'Edit S1' }))
    const width = await screen.findByRole('textbox', { name: /^Width/ })
    await user.clear(width)
    await user.type(width, '1900')
    await user.tab()
    expect(await screen.findByText(/it would stick out/)).toBeInTheDocument()
    expect(width).toHaveValue('1000')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByText(/from 1,000 mm/)).toBeInTheDocument()
    expect(screen.getByText(/from 2,000 mm/)).toBeInTheDocument()
  })

  it('a wrong price on a tray: Save says so and opens that unit on the Props tab', async () => {
    const { user } = await start([unit(1, 'S1', 0), unit(2, 'S2', 1000, { trays: [{ ...tray, rate: 1.155 }] })], 'Shop')
    await typeMore(user)
    await save(user)
    expect(await screen.findByText(/Not saved.*S2: The price can have at most two decimals/)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Props' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('combobox', { name: 'Unit' })).toHaveValue('walls.0.units.1')
    expect(api.updateSiteDesign).not.toHaveBeenCalled()
  })

  it('two wrong prices: the second line stays open while its price is typed again (task F.34)', async () => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [{ ...tray, rate: 1.155 }, { ...tray, id: 2, rate: 1.155 }] })], 'Shop')
    await typeMore(user)
    await save(user)
    await waitFor(() => expect(screen.getAllByRole('textbox', { name: /Price of one/ })).toHaveLength(2))
    const second = screen.getAllByRole('textbox', { name: /Price of one/ })[1]!
    await user.clear(second)
    await user.type(second, '25')
    await waitFor(() => expect(screen.getAllByText(/at most two decimals/)).toHaveLength(2)) // the first box and the Not saved line
    expect(second).toBeInTheDocument()
    expect(second).toHaveValue('25')
  })

  const packed = (id: number) => ({ ...tray, id, fromLeftMm: (id - 1) * 300 }) // side by side
  const line = (name: RegExp) => screen.getByRole('button', { name })
  it('removing the wrong tray takes its message along; the next one is not blamed (task F.35)', async () => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [{ ...tray, rate: 1.155 }, { ...tray, id: 2, rate: 100 }] })], 'Shop')
    await typeMore(user)
    await save(user)
    await screen.findByRole('textbox', { name: /Price of one/ })
    await user.click(screen.getByRole('button', { name: 'Remove Trays 1' }))
    await waitFor(() => expect(line(/^Trays 1/)).toHaveAttribute('aria-expanded', 'false'))
  })

  it('Fill puts a wrong count right: the message goes and the line stays open (task F.35)', async () => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [{ ...tray, rate: 1.155 }, { ...tray, id: 2, count: 0 }] })], 'Shop')
    await typeMore(user)
    await save(user)
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Fill' })).toHaveLength(2))
    const second = () => within(line(/^Trays 2/).closest('li')!)
    expect(second().getByRole('textbox', { name: 'Trays' })).toBeInvalid()
    await user.click(second().getByRole('button', { name: 'Fill' }))
    await waitFor(() => expect(second().getByRole('textbox', { name: 'Trays' })).toBeValid())
    expect(line(/^Trays 2/)).toHaveAttribute('aria-expanded', 'true')
  })

  it('a base with no picture chosen: back to no printed design, the line can be closed again (task F.35)', async () => {
    const base = { id: 1, baseTypeId: null, shape: 'Rectangle', widthMm: 300, depthMm: 200, heightMm: 50, tiers: 1, stepMm: 30, fromLeftMm: null, onBase: 0, colourId: null, printOn: 'Top', printBackdropId: null, rate: 100 }
    const { user } = await start([unit(1, 'S1', 0, { bases: [base] })], 'Shop')
    await typeMore(user)
    await save(user)
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Printed design' }), 'None')
    await user.click(line(/^Base 1/))
    await waitFor(() => expect(line(/^Base 1/)).toHaveAttribute('aria-expanded', 'false'))
  })

  it.each([19.99, 129.95, 1.15])('takes the price %d', async (rate) => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [{ ...tray, rate }] })], 'Shop')
    await typeMore(user)
    api.updateSiteDesign.mockResolvedValue(room([]))
    await save(user)
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalled())
  })

  it('the server refuses a box on another tab: the reason shows and that tab opens', async () => {
    const { user } = await start(row(), 'Shop')
    await typeMore(user)
    api.updateSiteDesign.mockRejectedValue(new ApiError(400, { errors: { 'walls[1].openings': ['Two openings overlap.'] } }))
    await save(user)
    expect(await screen.findByText(/Not saved.*Right: Two openings overlap/)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Walls & openings' })).toHaveAttribute('aria-selected', 'true')
  })

  it('Undo tapped while the save is on its way is kept as an unsaved change', async () => {
    const { user } = await start(row(), 'Units')
    await user.click(await screen.findByRole('button', { name: 'Remove S3' }))
    let answer: (d: ShopDesign) => void = () => {}
    api.updateSiteDesign.mockReturnValueOnce(new Promise<ShopDesign>((r) => { answer = r })).mockResolvedValue(room(row()))
    await save(user)
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await act(async () => answer({ ...room(row().slice(0, 2)), version: 2 }))
    expect(await screen.findByRole('button', { name: 'Edit S3' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled())
    await save(user)
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalledTimes(2))
    expect(sentUnits().map((u) => u.code)).toEqual(['S1', 'S2', 'S3'])
  })

  it('Undo of a template brings the walls back with their units on the Units tab (task F.40)', async () => {
    const { user } = await start(row(), 'Walls & openings')
    await user.click(await screen.findByRole('button', { name: 'Start from a template' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Draw walls' }))
    expect(await screen.findByText(/^Next: tap Make my shop/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('button', { name: 'Edit S1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit S3' })).toBeInTheDocument()
  })

  const extras = () => screen.getByText(/^Bases and trays/).closest('details')!
  it('bases and trays wait in a closed row on a unit without any (task F.40)', async () => {
    const { user } = await start([unit(1, 'S1', 0), unit(2, 'S2', 1000, { trays: [{ ...tray, count: 6 }] })], 'Props')
    expect(await screen.findByText('Bases and trays')).toBeInTheDocument()
    expect(extras().open).toBe(false)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Unit' }), 'walls.0.units.1')
    expect(screen.getByText('Bases and trays · 6 trays')).toBeInTheDocument()
    expect(extras().open).toBe(true)
  })

  it('the row closes by a tap and opens again for a tray tapped in 3D, each time (task F.40)', async () => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [tray] })], 'Props')
    await screen.findByText('Bases and trays · 1 tray')
    for (let k = 0; k < 2; k++) {
      await user.click(screen.getByText(/^Bases and trays/))
      expect(extras().open).toBe(false)
      await user.click(screen.getByRole('button', { name: 'Tap a tray in 3D' }))
      expect(extras().open).toBe(true)
      expect(line(/^Trays 1/)).toHaveAttribute('aria-expanded', 'true')
    }
  })

  it('the Props tab stays on its unit when one before it is removed', async () => {
    const { user } = await start(row(), 'Props')
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Unit' }), 'walls.0.units.1')
    await user.click(screen.getByRole('tab', { name: 'Units' }))
    await user.click(await screen.findByRole('button', { name: 'Remove S1' }))
    await user.click(screen.getByRole('tab', { name: 'Props' }))
    const pick = await screen.findByRole<HTMLSelectElement>('combobox', { name: 'Unit' })
    expect(within(pick).getByRole<HTMLOptionElement>('option', { selected: true }).textContent).toContain('S2')
  })

  // Task F.41: which unit the 3D buttons act on.
  const state = (text: string) => expect(screen.getByText(/^Picked:/)).toHaveTextContent(text)
  it('a unit picked in either list is passed on to 3D; opening a design or coming back to the tab picks nothing (task F.41)', async () => {
    const { user } = await start(row(), 'Props')
    state('Picked: none, from a list 0 times')
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Unit' }), 'walls.0.units.1')
    state('Picked: walls.0.units.1, from a list 1 times')
    await user.click(screen.getByRole('tab', { name: 'Shop' }))
    state('Picked: none, from a list 1 times')
    await user.click(screen.getByRole('tab', { name: 'Units' }))
    state('Picked: walls.0.units.1, from a list 1 times')
    await user.click(screen.getByRole('button', { name: /^S3 · / }))
    state('Picked: walls.0.units.2, from a list 2 times')
  })

  it('the picked unit is followed when one before it goes, and never replaced by the next one (task F.41)', async () => {
    const { user } = await start(row(), 'Units')
    await user.click(await screen.findByRole('button', { name: /^S2 · / }))
    await user.click(screen.getByRole('button', { name: 'Remove S1' }))
    state('Picked: walls.0.units.0,')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    state('Picked: walls.0.units.1,')
    await user.click(screen.getByRole('button', { name: 'Remove S2' }))
    state('Picked: none')
  })

  it('a unit just added is the one the 3D buttons act on, not the one chosen before (task F.41)', async () => {
    const { user } = await start(row().slice(0, 2), 'Units')
    await user.click(await screen.findByRole('button', { name: /^S2 · / }))
    const adds = within(screen.getAllByRole('group', { name: /^Add / })[0]!).getAllByRole('button')
    await user.click(adds[0]!)
    await waitFor(() => state('Picked: walls.0.units.2,'))
  })

  it('another tab or unit starts at the top, a line tapped in 3D and typing do not (task F.41)', async () => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [tray] }), unit(2, 'S2', 1000), unit(3, 'S3', 2000)], 'Units')
    const box = screen.getByRole('tabpanel', { name: 'Units' }).parentElement!
    box.scrollTop = 300
    await user.click(screen.getByRole('button', { name: /^S2 · / })) // stays where the finger is
    expect(box.scrollTop).toBe(300)
    await user.click(screen.getByRole('tab', { name: 'Props' }))
    expect(box.scrollTop).toBe(0)
    box.scrollTop = 300
    await user.selectOptions(screen.getByRole('combobox', { name: 'Unit' }), 'walls.0.units.1')
    expect(box.scrollTop).toBe(0)
    box.scrollTop = 300
    await user.click(screen.getByRole('button', { name: 'Tap a tray in 3D' }))
    expect(box.scrollTop).toBe(300)
    await user.click(screen.getByRole('button', { name: 'Tap the third unit in 3D' }))
    expect(box.scrollTop).toBe(0)
    box.scrollTop = 300
    await user.click(screen.getByRole('button', { name: 'Tap the third unit in 3D' })) // the same unit
    expect(box.scrollTop).toBe(300)
    await user.click(screen.getByRole('tab', { name: 'Shop' }))
    box.scrollTop = 300
    await typeMore(user)
    expect(box.scrollTop).toBe(300)
  })

  it('a line tapped in 3D is not scrolled to again when the tab is opened later (task F.41), nor when a refused change draws it anew', async () => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [packed(1), packed(2)] })], 'Props')
    const jumps = vi.fn()
    Element.prototype.scrollIntoView = function (o) { if ((o as ScrollIntoViewOptions)?.behavior === 'smooth') jumps() }
    try {
      await user.click(await screen.findByRole('button', { name: 'Tap a tray in 3D' }))
      expect(jumps).toHaveBeenCalledTimes(1)
      const left = screen.getByRole('textbox', { name: /^From left/ })
      await user.clear(left)
      await user.type(left, '250')
      await user.tab()
      await screen.findByText(/it would stick out/)
      expect(jumps).toHaveBeenCalledTimes(1)
      await user.click(screen.getByRole('tab', { name: 'Units' }))
      await user.click(screen.getByRole('tab', { name: 'Props' }))
      expect(line(/^Trays 1/)).toHaveAttribute('aria-expanded', 'true')
      expect(jumps).toHaveBeenCalledTimes(1)
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })

  const isOpen = (name: RegExp, open: boolean) => expect(line(name)).toHaveAttribute('aria-expanded', String(open))
  it('Undo of a removed line leaves the line opened since open, not the one that came back', async () => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [packed(1), { ...packed(2), rate: 200 }] })], 'Props')
    await user.click(await screen.findByRole('button', { name: 'Remove Trays 1' }))
    await user.click(line(/^Trays 1/))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    isOpen(/^Trays 1/, false)
    isOpen(/^Trays 2/, true)
    expect(screen.getByRole('textbox', { name: /Price of one/ })).toHaveValue('200')
  })

  it('a row whose last prop goes on the elevation does not open the next one', async () => {
    const prop = { id: 7, productName: 'Bust', variantLabel: null, lengthMm: 100, widthMm: 100, heightMm: 100, isActive: true, source: 'Model' }
    const placed = (id: number, shelf: number) => ({ id, propId: 7, shelf, board: 0, onBase: 0, quantity: 1, positions: null, bodyColourId: null, metalColourId: null, marginLeftMm: null, marginRightMm: null, gapMm: null })
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [type], props: [prop] })
    api.getSiteDesign.mockResolvedValue(room([unit(1, 'S1', 0, { glassHeightMm: 1500, shelfHeights: [500], placements: [placed(1, 0), placed(2, 1)] })]))
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Props' }))
    await user.click(screen.getAllByRole('button', { name: /^1 × Bust/ })[0]!)
    await user.click(screen.getByRole('button', { name: 'Remove the first row on the elevation' }))
    expect(screen.getAllByRole('button', { name: /^1 × Bust/ })).toHaveLength(1)
    isOpen(/^1 × Bust/, false)
  })

  it('Swap for a bigger prop lowers the count to what fits and says so; Undo puts both back (task F.49)', async () => {
    const small = { id: 7, productName: 'Bust', variantLabel: null, lengthMm: 100, widthMm: 300, heightMm: 100, isActive: true, source: 'Model' }
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [type], props: [small, { ...small, id: 8, productName: 'Neck', lengthMm: 300 }, { ...small, id: 9, productName: 'Giant', heightMm: 5000 }] })
    const placed = { id: 1, propId: 7, shelf: 0, board: 0, onBase: 0, quantity: 8, positions: null, bodyColourId: null, metalColourId: null, marginLeftMm: null, marginRightMm: null, gapMm: null }
    api.getSiteDesign.mockResolvedValue(room([unit(1, 'S1', 0, { glassHeightMm: 1500, placements: [placed] })]))
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Props' }))
    await user.click(await screen.findByRole('button', { name: /^8 × Bust/ }))
    await swapFor(user, /^Neck/)
    await checked()
    expect(screen.getByRole('button', { name: /^3 × Neck/ })).toBeInTheDocument()
    expect(screen.queryByText(/it would stick out/)).toBeNull()
    expect(screen.getByText('Only 3 fit: count lowered from 8')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: /^8 × Bust/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Swap for' }))
    expect(within(await screen.findByRole('dialog', { name: 'Swap for' })).getByRole('button', { name: /^Giant/ })).toBeDisabled() // task F.53
  })

  it('Swap for on props placed by hand: spread beside the other row, and Undo puts each one back (task F.49, review)', async () => {
    const small = { id: 7, productName: 'Bust', variantLabel: null, lengthMm: 100, widthMm: 100, heightMm: 100, isActive: true, source: 'Model' }
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [type], props: [small, { ...small, id: 8, productName: 'Neck', lengthMm: 300 }] })
    const placed = (id: number, propId: number, xs: number[]) => ({ id, propId, shelf: 0, board: 0, onBase: 0, quantity: xs.length, positions: xs.map((x) => ({ x, z: 0 })), bodyColourId: null, metalColourId: null, marginLeftMm: null, marginRightMm: null, gapMm: null })
    const shop = room([unit(1, 'S1', 0, { glassHeightMm: 1500, placements: [placed(1, 7, [-400, -280, -160]), placed(2, 8, [300])] })])
    api.getSiteDesign.mockResolvedValue(shop)
    api.updateSiteDesign.mockResolvedValue(shop)
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Props' }))
    await user.click(await screen.findByRole('button', { name: /^3 × Bust/ }))
    await swapFor(user, /^Neck/)
    await checked()
    expect(screen.getByRole('button', { name: /^3 × Neck/ })).toBeInTheDocument() // in two rows, between the left side and the other neck
    expect(screen.getByText(/^Arranged evenly/)).toBeInTheDocument()
    expect(Number(screen.getByRole<HTMLInputElement>('textbox', { name: /^Right margin/ }).value)).toBeGreaterThan(300)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await user.click(screen.getByRole('tab', { name: 'Shop' }))
    await typeMore(user)
    await save(user)
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalled())
    expect(api.updateSiteDesign.mock.lastCall![1].walls[0].units[0].placements[0]).toMatchObject({ propId: 7, quantity: 3, marginRightMm: null, positions: [{ x: -400, z: 0 }, { x: -280, z: 0 }, { x: -160, z: 0 }] })
  })

  it('Undo of a swap never changes another row that moved into its place (review)', async () => {
    const small = { id: 7, productName: 'Bust', variantLabel: null, lengthMm: 100, widthMm: 300, heightMm: 100, isActive: true, source: 'Model' }
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [type], props: [small, { ...small, id: 8, productName: 'Neck', lengthMm: 300 }] })
    const placed = (id: number, propId: number, shelf: number, quantity: number) => ({ id, propId, shelf, board: 0, onBase: 0, quantity, positions: null, bodyColourId: null, metalColourId: null, marginLeftMm: null, marginRightMm: null, gapMm: null })
    api.getSiteDesign.mockResolvedValue(room([unit(1, 'S1', 0, { glassHeightMm: 1500, shelfHeights: [500], placements: [placed(1, 7, 0, 8), placed(2, 8, 1, 2)] })]))
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Props' }))
    await user.click(await screen.findByRole('button', { name: /^8 × Bust/ }))
    await swapFor(user, /^Neck/)
    await user.click(screen.getByRole('button', { name: 'Remove Neck · null from Deck' }))
    const said = screen.getByText('Only 3 fit: count lowered from 8').closest('li')!
    await user.click(within(said).getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: /^2 × Neck/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^8 × Bust/ })).toBeNull()
    expect(screen.getByText('Swap not undone')).toBeInTheDocument()
  })

  it('Duplicate of a counter whose props do not fit is refused with the reason, not called added (review)', async () => {
    const prop = { id: 7, productName: 'Bust', variantLabel: null, lengthMm: 100, widthMm: 100, heightMm: 50, isActive: true, source: 'Model' }
    const full = { id: 1, propId: 7, shelf: 0, board: 0, onBase: 0, quantity: 400, positions: null, bodyColourId: null, metalColourId: null, marginLeftMm: null, marginRightMm: null, gapMm: null }
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [type, counter], props: [prop] })
    api.getSiteDesign.mockResolvedValue(design({ walls: 'ABCD'.split('').map((n, i) => ({ ...wall(i + 1, n), lengthMm: 6000 })) as never, freeUnits: [{ ...floorUnit(3000, 3000), placements: [full] }] as never }))
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Units' }))
    await user.click(await screen.findByRole('button', { name: 'Duplicate C1' }))
    await checked()
    expect(screen.queryByText(/^Copy C2 of C1 added/)).toBeNull()
    expect(screen.getAllByText(/it would stick out/)).not.toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Edit C2' })).toBeNull()
  })

  it('Copy units from leaves out only the unit behind a counter and names it (task F.49)', async () => {
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: [type, counter, drawers] })
    api.getSiteDesign.mockResolvedValue(design({ walls: [wall(1, 'Back'), wall(2, 'Right'), wall(3, 'Front', row()), wall(4, 'Left')] as never, freeUnits: [{ ...floorUnit(2650, 350) }] as never })) // over 2050–3250 of Back
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: 'Units' }))
    await user.click((await screen.findAllByRole('button', { name: 'Copy units from' }))[0]!)
    const box = within(await screen.findByRole('dialog'))
    expect(box.getByRole('status')).toHaveTextContent(/^2 units fit\..*behind a counter\): S3\.$/)
    await user.click(box.getByRole('button', { name: 'Copy units' }))
    await checked()
    expect(screen.queryByText(/it would stick out/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Edit S5' })).toBeInTheDocument()
  })

  it('Duplicate on a wall goes past a counter, then says there is no room (task F.49)', async () => {
    const { user } = await startFloor(square, [floorUnit(1700, 350)]) // over 1100–2300 of wall A
    await user.click((await screen.findAllByRole('button', { name: 'Shelf' }))[0]!)
    await user.click(await screen.findByRole('button', { name: 'Duplicate S1' }))
    await checked()
    expect(screen.getByText(/^from 2,300 mm|· from 2,300 mm/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Duplicate S1' }))
    expect(screen.getByText('No room on A for a copy of S1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit S3' })).toBeNull()
  })

  it('the first unit goes, none was picked: the next one does not show with a line open', async () => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [tray] }), unit(2, 'S2', 1000, { trays: [tray] })], 'Props')
    await user.click(await screen.findByRole('button', { name: /^Trays 1/ }))
    isOpen(/^Trays 1/, true)
    await user.click(screen.getByRole('tab', { name: 'Units' }))
    await user.click(screen.getByRole('button', { name: 'Remove S1' }))
    await user.click(screen.getByRole('tab', { name: 'Props' }))
    isOpen(/^Trays 1/, false)
  })

  it('two lines refused by the server both open', async () => {
    const { user } = await start([unit(1, 'S1', 0, { trays: [packed(1), packed(2)] })], 'Shop')
    await typeMore(user)
    api.updateSiteDesign.mockRejectedValue(new ApiError(400, { errors: { 'walls[0].units[0].trays[0].rate': ['Too dear.'], 'walls[0].units[0].trays[1].rate': ['Too cheap.'] } }))
    await save(user)
    expect(await screen.findByText(/Not saved.*Too dear\. Too cheap\./)).toBeInTheDocument()
    isOpen(/^Trays 1/, true)
    isOpen(/^Trays 2/, true)
    const second = screen.getAllByRole('textbox', { name: /Price of one/ })[1]!
    expect(second).toBeInvalid()
    await user.type(second, '5')
    await waitFor(() => isOpen(/^Trays 1/, false)) // checked again: right on this side
    api.updateSiteDesign.mockResolvedValue(room([]))
    await save(user)
    await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalledTimes(2))
  })

  it('a refused level in the On list keeps the keyboard there', async () => {
    const base = { id: 1, baseTypeId: null, shape: 'Rectangle', widthMm: 300, depthMm: 200, heightMm: 600, tiers: 1, stepMm: 30, fromLeftMm: null, onBase: 0, shelf: 0, colourId: null, printOn: 'None', printBackdropId: null, rate: 100 }
    const { user } = await start([unit(1, 'S1', 0, { glassHeightMm: 1500, shelfHeights: [700, 1000], bases: [base] })], 'Props')
    await user.click(await screen.findByRole('button', { name: /^Base 1/ }))
    const on = () => screen.getByRole('combobox', { name: /^On/ })
    const before = on()
    before.focus()
    await user.selectOptions(before, '1')
    expect(await screen.findByText(/it would stick out/)).toBeInTheDocument()
    expect(on()).toHaveValue('0')
    await waitFor(() => expect(on()).toHaveFocus())
  })

  it('a unit chosen in the Units list is kept on the screen', async () => {
    const { user } = await start(row(), 'Units')
    const seen: Element[] = []
    Element.prototype.scrollIntoView = function () { seen.push(this) }
    try {
      const name = await screen.findByRole('button', { name: /^S2 · / })
      await user.click(name)
      await waitFor(() => expect(seen).toContain(name.closest('li')))
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })
})
