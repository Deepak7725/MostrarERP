import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../../shared/ui'
import { draftKey, readDraft } from '../designDraft'
import { SiteDesignFormPage } from '../SiteDesignFormPage'
import type { ShopDesign, ShopDesignInput } from '../siteDesignsApi'
import type { CounterSceneProps } from '../scene/counter/CounterScene'
import { ApiError } from '../../../shared/api/http'
import { baseType, boardType, boxType, bust, caseType, neck, nicheType, ring, trayType, wall, wallType } from './testUnit'

// Task K.2a: a counter from its first picture to its save, as a person taps it. The 3D is a stand-in: no WebGL here.

const api = vi.hoisted(() => ({ getSiteDesign: vi.fn(), updateSiteDesign: vi.fn(), createSiteDesign: vi.fn(), getSiteDesigns: vi.fn(), getSiteDesignOptions: vi.fn() }))
vi.mock('../siteDesignsApi', async (real) => ({ ...(await real<typeof import('../siteDesignsApi')>()), ...api }))
vi.mock('../../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('../../auth/permissions', async (real) => ({ ...(await real<typeof import('../../auth/permissions')>()), usePermission: () => true }))
vi.mock('../../crm/customersApi', async (real) => ({ ...(await real<typeof import('../../crm/customersApi')>()), getCustomers: async () => ({ items: [{ id: 7, businessName: 'Sri Lakshmi' }, { id: 8, businessName: 'Devi Gold' }], total: 2 }), getCustomer: async (id: number) => ({ businessName: id === 7 ? 'Sri Lakshmi' : 'Devi Gold' }) }))
vi.mock('../share/has3d', () => ({ has3d: () => true }))
vi.mock('../../crm/leadsApi', async (real) => ({ ...(await real<typeof import('../../crm/leadsApi')>()), getLeads: async () => ({ items: [], total: 0 }) }))
vi.mock('./ReadyScene', () => ({
  default: ({ unit, open, picked, onLevel, onChoose, chosen, refused, drag }: CounterSceneProps) => (
    <div data-testid="scene" data-unit={JSON.stringify(unit)}>
      <p>{open === null ? `Whole, picked ${picked}` : `Open ${open}`}{chosen ? ', chosen' : ''}</p>
      {refused && <p>In red: {refused.unit.placements[refused.hit.placement!]?.propId}</p>}
      <button type="button" onClick={() => onLevel(1)}>Tap the second shelf</button>
      <button type="button" onClick={() => onChoose({ unit: 'freeUnits.0', placement: 0, piece: 0, rotationY: 0 })}>Tap a prop</button>
      <button type="button" onClick={() => onChoose({ unit: 'freeUnits.0', base: 0, rotationY: 0 })}>Tap a base</button>
      <button type="button" onClick={() => onChoose({ unit: 'freeUnits.0', base: 1, rotationY: 0 })}>Tap the top base</button>
      <button type="button" onClick={() => drag.onLevel({ unit: 'freeUnits.0', placement: 0, piece: 0, rotationY: 0 }, 1, () => undefined)}>Send up</button>
    </div>
  ),
}))

const options = {
  people: [], statuses: [], canAssign: false, unitTypes: [wallType, boxType, { ...boxType, id: 3, name: 'Front counter', isActive: false }], colours: [], themes: [{ id: 1, name: 'Royal', isActive: true, backdropId: 4 }], backdrops: [],
  props: [bust, neck, ring], propTypes: [{ id: 1, name: 'Busts', isActive: true }], eyeHeightMm: 1600, baseTypes: [baseType, { ...baseType, id: 9, name: 'Small top', isSubBase: true, widthMm: 150, depthMm: 100 }, { ...baseType, id: 10, name: 'Big top', isSubBase: true, widthMm: 580, depthMm: 280 }], trayTypes: [trayType],
}
/** The server's answer to a save: the same with numbers. */
const answer = (input: ShopDesignInput, id = 31) => ({
  ...input, id, number: 'SD/0031', revision: 'A', status: 'Draft', version: 1, canEdit: true, canMakeQuotation: true, canRevise: false, quotation: null, revisions: [], partyName: 'Sri Lakshmi', updatedAtUtc: '2026-12-31T05:00:00Z', isCounter: true,
  freeUnits: input.freeUnits.map((u, i) => ({ ...u, id: 100 + i, placements: u.placements.map((p, k) => ({ ...p, id: 200 + k })) })),
}) as unknown as ShopDesign

function open(path = '/site-designs/counter/new') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const page = <SiteDesignFormPage />
  const router = createMemoryRouter([{ path: '/site-designs/counter/new', element: page }, { path: '/site-designs/new', element: page }, { path: '/site-designs/:id/edit', element: page }, { path: '*', element: <p>Elsewhere</p> }], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return { router, user: userEvent.setup() }
}
type User = ReturnType<typeof userEvent.setup>
const press = async (user: User, name: string | RegExp) => user.click(await screen.findByRole('button', { name }))
/** The Undo arrow that stays over the picture. */
const arrow = async (user: User) => user.click(await screen.findByTitle('Undo'))
const unit = async () => JSON.parse((await screen.findByTestId('scene')).dataset.unit!) as { shelfHeights: number[]; placements: { propId: number; shelf: number; quantity: number; onBase: number }[]; bases: object[] }
const onEach = async () => (await unit()).placements.map((p) => [p.propId, p.shelf, p.quantity])
/** A wall counter with one shelf, Shelf 1 open. */
const wallWithShelf = async (user: User) => {
  await press(user, 'Wall counter')
  await press(user, 'One shelf more')
  await press(user, 'Shelf 1')
  await press(user, 'Edit this shelf')
}

beforeEach(() => {
  localStorage.clear()
  Object.values(api).forEach((f) => f.mockReset())
  api.getSiteDesignOptions.mockResolvedValue(options)
  api.getSiteDesigns.mockResolvedValue({ items: [], total: 0 })
  api.createSiteDesign.mockImplementation(async (input: ShopDesignInput) => answer(input))
  Element.prototype.hasPointerCapture = () => false
})
afterEach(() => vi.restoreAllMocks())

describe('a new counter', () => {
  it('starts with the two pictures, then the empty cabinet; no customer is asked yet', async () => {
    const { user } = open()
    expect(await screen.findByRole('button', { name: 'Front counter' })).toBeVisible()
    await press(user, 'Wall counter')
    expect(await unit()).toMatchObject({ shelfHeights: [], placements: [], bases: [], trays: [], backdropId: null, unitTypeId: 1 })
    expect(screen.getByRole('textbox', { name: 'Counter name' })).toHaveValue('Wall counter 1')
    expect(screen.queryByText('Whose counter is it?')).toBeNull()
  })

  it('says what to switch on when no counter type is active', async () => {
    api.getSiteDesignOptions.mockResolvedValue({ ...options, unitTypes: options.unitTypes.map((t) => ({ ...t, isActive: false })) })
    open()
    expect(await screen.findByText(/Switch on a wall showcase or a counter/)).toBeVisible()
  })

  it('asks whose it is at Save, then saves a counter without a theme and offers the next step', async () => {
    api.getSiteDesigns.mockResolvedValue({ items: [{ floorName: 'Wall counter 1' }], total: 1 })
    const { user, router } = open()
    await wallWithShelf(user)
    await press(user, 'Add Bust · Std')
    await press(user, 'Save')
    await user.dblClick(await screen.findByRole('button', { name: 'Devi Gold' })) // the second tap of a double tap on Save
    expect(api.createSiteDesign).not.toHaveBeenCalled()
    await press(user, 'Sri Lakshmi')
    await press(user, 'Save for Sri Lakshmi')
    await waitFor(() => expect(api.createSiteDesign).toHaveBeenCalledTimes(1))
    expect(api.createSiteDesign.mock.lastCall![0]).toMatchObject({ isCounter: true, customerId: 7, leadId: null, floorName: 'Wall counter 2', themeId: null, walls: [], freeUnits: [{ shelfHeights: [600], placements: [{ propId: 1, shelf: 0, quantity: 1 }] }] })
    expect(await screen.findByRole('button', { name: 'Make quotation' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Back to the counters' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/site-designs/31/edit')
    expect(await unit()).toMatchObject({ shelfHeights: [600] })
  })

  it('its unsaved copy is offered to the next new counter, never to a new shop design', async () => {
    const { user } = open('/site-designs/counter/new?leadId=4')
    await press(user, 'Wall counter')
    await waitFor(() => expect(readDraft(draftKey(2, null, { customerId: null, leadId: 4 }, 'counter'))).not.toBeNull())
    expect(readDraft(draftKey(2, null, { customerId: null, leadId: 4 }))).toBeNull()
  })
})

describe('shelves', () => {
  it('one tap adds a prop to the open shelf, − takes it away, Undo brings it back', async () => {
    const { user } = open()
    await wallWithShelf(user)
    expect(await screen.findByRole('heading', { name: 'Shelf 1 of 2' })).toBeVisible()
    await press(user, 'Add Bust · Std')
    await press(user, 'Add Bust · Std')
    expect(await onEach()).toEqual([[1, 0, 2]])
    await press(user, 'One Bust · Std less')
    expect(await onEach()).toEqual([[1, 0, 1]])
    await arrow(user)
    expect(await onEach()).toEqual([[1, 0, 2]])
    await arrow(user)
    expect(await onEach()).toEqual([[1, 0, 1]])
  })

  it('removing a shelf with things on it asks, and puts them on the one below', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Go to Shelf 2')
    await press(user, 'Add Neck · Std')
    await press(user, 'Back to the counter')
    await press(user, 'One shelf less')
    const box = await screen.findByRole('dialog', { name: 'Remove Shelf 2?' })
    await user.click(within(box).getByRole('button', { name: 'Put them on Shelf 1' }))
    expect(await unit()).toMatchObject({ shelfHeights: [], placements: [{ propId: 3, shelf: 0, quantity: 1 }] })
    await arrow(user)
    expect(await unit()).toMatchObject({ shelfHeights: [600], placements: [{ shelf: 1 }] })
  })

  it('copies one shelf to the others and empties one, with Undo', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Add Neck · Std')
    await press(user, 'Copy to other shelves')
    await press(user, 'Copy')
    expect(await onEach()).toEqual([[3, 0, 1], [3, 1, 1]])
    await press(user, 'Empty this shelf')
    expect(await onEach()).toEqual([[3, 1, 1]])
    await user.click(screen.getAllByRole('button', { name: 'Undo' }).at(-1)!) // the one in the message
    expect(await onEach()).toEqual([[3, 0, 1], [3, 1, 1]])
  })

  it('a base with things on it asks before it goes', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await user.click(await screen.findByRole('tab', { name: 'Bases' }))
    await press(user, 'Add Low base')
    await press(user, 'Add Ring stand · Std')
    expect((await unit()).placements).toMatchObject([{ propId: 2, onBase: 1 }])
    await user.click(within(screen.getByRole('region', { name: /^Chosen/ })).getByRole('button', { name: 'Remove' }))
    await press(user, 'Put them on the shelf')
    expect(await unit()).toMatchObject({ bases: [], placements: [{ propId: 2, shelf: 0, onBase: 0 }] })
  })

  it('a tapped prop can be changed for another', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Add Bust · Std')
    await press(user, 'Tap a prop')
    await press(user, 'Change')
    await press(user, /^Neck/)
    expect(await onEach()).toEqual([[3, 0, 1]])
    expect(screen.getByRole('region', { name: 'Chosen: Neck · Std' })).toBeVisible()
  })

  it('messages of the room editor use the names people see here', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Add Neck · Std')
    await press(user, 'Send up')
    expect(await screen.findByText(/moved to Shelf 2/)).toBeVisible()
  })

  it('a front counter opens at its glass top and says why a bust does not go in', async () => {
    const { user } = open()
    await press(user, 'Front counter')
    expect(screen.queryByRole('button', { name: 'One shelf more' })).toBeNull()
    await press(user, 'Edit the glass top')
    await user.click(await screen.findByText(/too tall for the glass top/))
    expect(await screen.findByRole('button', { name: /Bust.*Too tall: 38 cm, room for 14.8 cm|Bust.*Too tall: 380 mm, room for 148 mm/ })).toHaveAttribute('aria-disabled', 'true')
  })

  it('under the glass has its own words, and heights stand out on the tiles', async () => {
    const { user } = open()
    await press(user, 'Front counter')
    await press(user, 'Edit the glass top')
    await press(user, /^Add Ring stand/)
    expect(await screen.findByRole('group', { name: 'Under the glass' })).toBeVisible()
    expect(screen.queryByText(/this shelf/)).toBeNull()
    expect(screen.getByText('H 60 mm')).toBeVisible()
    await user.click(screen.getByRole('tab', { name: 'Bases' }))
    expect(await screen.findByText('H 40 mm')).toBeVisible()
  })

  it('a prop at the back that is in the way of a backdrop is named, and one button moves it', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Add Neck · Std')
    await press(user, 'Tap a prop')
    await user.click(screen.getByRole('radio', { name: 'Back' }))
    await user.click(screen.getByRole('radio', { name: 'Arch' }))
    expect(await screen.findByText('Neck · Std is in the way')).toBeVisible()
    await press(user, 'Move it forward')
    expect(await unit()).toMatchObject({ shelfLooks: [{ shelf: 0, backPanel: 'Arch' }] })
    await arrow(user)
    expect(screen.getByRole('radio', { name: 'Arch' })).not.toBeChecked()
  })

  it('a refused tap shows the prop in red for a moment and changes nothing', async () => {
    const { user } = open('/site-designs/counter/new?customerId=7')
    await press(user, 'Front counter')
    await press(user, 'Edit the glass top')
    await user.click(await screen.findByText(/too tall for the glass top/))
    const before = await unit()
    await press(user, /^Add Bust/)
    expect(screen.getByText('In red: 1')).toBeVisible()
    expect(screen.getByText(/Bust.* does not fit/)).toBeVisible()
    expect(await unit()).toEqual(before)
    await user.click(screen.getByRole('tab', { name: 'Trays' })) // any other tap takes it away
    expect(screen.queryByText(/^In red/)).toBeNull()
    await user.click(screen.getByRole('tab', { name: 'Props' }))
    await user.click(await screen.findByText(/too tall for the glass top/))
    await press(user, /^Add Bust/)
    await press(user, 'Back to the counter')
    expect(screen.queryByText(/^In red/)).toBeNull()
    await press(user, 'Edit the glass top')
    await user.click(await screen.findByText(/too tall for the glass top/))
    await press(user, /^Add Bust/)
    expect(screen.getByText('In red: 1')).toBeVisible()
    await waitFor(() => expect(screen.queryByText(/^In red/)).toBeNull(), { timeout: 3000 })
    expect(screen.getByText(/Bust.* does not fit/)).toBeVisible() // the words stay longer
    await waitFor(() => expect(readDraft(draftKey(2, null, { customerId: 7, leadId: null }, 'counter'))?.values.freeUnits[0]!.placements).toEqual([]))
    await press(user, 'Save')
    await waitFor(() => expect(api.createSiteDesign).toHaveBeenCalled())
    expect(api.createSiteDesign.mock.lastCall![0].freeUnits[0]!.placements).toEqual([])
  })
})

describe('saving', () => {
  it('two quick taps on Save make one counter, and nothing can be changed meanwhile', async () => {
    let names = () => {}
    api.getSiteDesigns.mockImplementation(() => new Promise((r) => { names = () => r({ items: [], total: 0 }) }))
    const { user } = open('/site-designs/counter/new?customerId=7')
    await press(user, 'Wall counter')
    await user.dblClick(await screen.findByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: /Save/ })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Counter name' }).closest('[inert]')).not.toBeNull()
    fireEvent.submit(document.querySelector('form')!)
    names()
    await screen.findByRole('button', { name: 'Back to the counters' })
    expect(api.createSiteDesign).toHaveBeenCalledTimes(1)
    expect(api.getSiteDesigns).toHaveBeenCalledTimes(1)
  })

  it('a wrong customer can be changed when the save failed; once saved it cannot', async () => {
    api.createSiteDesign.mockRejectedValueOnce(new ApiError(500, { title: 'Down' } as never))
    const { user } = open()
    await press(user, 'Wall counter')
    await press(user, 'Save')
    await press(user, 'Sri Lakshmi')
    await press(user, 'Save for Sri Lakshmi')
    expect(await screen.findByText('Sri Lakshmi')).toBeVisible()
    await screen.findByText(/Not saved/)
    await press(user, 'Change whose counter it is')
    await press(user, 'Devi Gold')
    await press(user, 'Use Devi Gold')
    expect(await screen.findByText('Devi Gold')).toBeVisible()
    expect(api.createSiteDesign).toHaveBeenCalledTimes(1) // picking is not saving here
    await press(user, 'Save')
    await waitFor(() => expect(api.createSiteDesign).toHaveBeenCalledTimes(2))
    expect(api.createSiteDesign.mock.lastCall![0]).toMatchObject({ customerId: 8 })
    await screen.findByRole('button', { name: 'Back to the counters' })
    expect(screen.queryByRole('button', { name: 'Change whose counter it is' })).toBeNull()
  })

  it('Enter in a search box does not save', async () => {
    api.getSiteDesignOptions.mockResolvedValue({ ...options, props: Array.from({ length: 14 }, (_, i) => ({ ...ring, id: 50 + i, productName: `Ring ${i}` })) })
    const { user } = open('/site-designs/counter/new?customerId=7')
    await wallWithShelf(user)
    await user.type(await screen.findByRole('searchbox', { name: 'Search props' }), 'Ring 3{Enter}')
    expect(api.getSiteDesigns).not.toHaveBeenCalled()
    expect(api.createSiteDesign).not.toHaveBeenCalled()
  })
})

describe('sliding and undoing', () => {
  it('a scroll that begins on a slider changes nothing', async () => {
    const { user } = open('/site-designs/counter/new?customerId=7')
    await press(user, 'Wall counter')
    const track = (await screen.findByRole('slider', { name: 'Width' })).closest<HTMLElement>('[aria-disabled]')!
    track.getBoundingClientRect = () => ({ left: 0, width: 370, top: 0, height: 44, right: 370, bottom: 44, x: 0, y: 0, toJSON: () => '' })
    Element.prototype.setPointerCapture = () => undefined
    const before = (await unit() as unknown as { widthMm: number }).widthMm
    fireEvent(track, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, button: 0 }))
    expect((await unit() as unknown as { widthMm: number }).widthMm).not.toBe(before)
    fireEvent(track, new MouseEvent('pointercancel', { bubbles: true, clientX: 300 }))
    expect(await unit()).toMatchObject({ widthMm: before })
    expect(screen.getByRole('textbox', { name: /^Width/ })).toHaveValue(String(before))
  })

  it('why a size stopped stays to be read, until the counter changes; over the limit it says the limit', async () => {
    const { user } = open()
    await press(user, 'Wall counter')
    const box = screen.getByRole('textbox', { name: /^Width/ })
    await user.clear(box)
    await user.type(box, '9000{Enter}')
    expect(box).toHaveValue('4000')
    expect(await screen.findByText(/^The most here is/)).toBeVisible()
    await press(user, 'One shelf more')
    expect(screen.queryByText(/^The most here is/)).toBeNull()
  })

  it('Undo goes back to the empty counter, never to nothing', async () => {
    const { user } = open()
    await press(user, 'Wall counter')
    expect(screen.getByTitle('Undo')).toBeDisabled()
    await press(user, 'One shelf more')
    await arrow(user)
    expect(await unit()).toMatchObject({ shelfHeights: [] })
    expect(screen.getByTitle('Undo')).toBeDisabled()
  })

  it('a shelf that Undo took away does not open by itself when a new one comes', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Go to Shelf 2')
    await arrow(user)
    expect(await screen.findByText(/^Whole/)).toBeVisible()
    await press(user, 'One shelf more')
    expect(screen.getByText(/^Whole/)).toBeVisible()
  })
})

it('the keyboard goes on at the title of what opened', async () => {
  const { user } = open()
  await wallWithShelf(user)
  expect(screen.getByRole('heading', { name: 'Shelf 1 of 2' })).toHaveFocus()
  await press(user, 'Add Bust · Std')
  await press(user, 'Tap a prop')
  await press(user, 'Change')
  expect(screen.getByRole('heading', { name: 'Change it to' })).toHaveFocus()
  await press(user, 'Cancel')
  expect(screen.getByRole('heading', { name: 'Bust · Std' })).toHaveFocus()
  await press(user, 'Remove')
  expect(screen.getByRole('heading', { name: 'Shelf 1 of 2' })).toHaveFocus()
  await press(user, 'Back to the counter')
  expect(screen.getByRole('button', { name: 'Edit this shelf' })).toHaveFocus()
})

it('a base on top says what became of the props there, and with it chosen the next one goes beside it', async () => {
  const { user } = open()
  await wallWithShelf(user)
  await user.click(await screen.findByRole('tab', { name: 'Bases' }))
  await press(user, 'Add Low base')
  await press(user, 'Tap a base')
  await user.click(await screen.findByRole('tab', { name: 'Props' }))
  await press(user, 'Add Ring stand · Std')
  await user.click(within(screen.getByRole('region', { name: /^Chosen/ })).getByRole('button', { name: 'Big top' }))
  expect(await screen.findByText('Big top added')).toBeVisible()
  expect(screen.getAllByText(/1 prop (now stands on it|came off)/)[0]).toBeVisible() // it is also read out
  await arrow(user)
  await press(user, 'Tap a base')
  await user.click(within(screen.getByRole('region', { name: /^Chosen/ })).getByRole('button', { name: 'Small top' }))
  await press(user, 'Tap the top base')
  await user.click(await screen.findByRole('tab', { name: 'Bases' }))
  await press(user, 'Add Small top')
  expect((await unit()).bases).toMatchObject([{ onBase: 0 }, { onBase: 1 }, { onBase: 1 }])
})

it('a saved counter opens in this editor by its number', async () => {
  const saved = answer({ floorName: 'Bridal wall', customerId: 7, leadId: null, themeId: null, walls: [], freeUnits: [], assignedToId: 2, notes: null, showroomId: null } as unknown as ShopDesignInput)
  api.getSiteDesign.mockResolvedValue({ ...saved, freeUnits: [{ ...wallType, id: 5, unitTypeId: 1, code: null, shelfHeights: [700], placements: [], bases: [], trays: [], shelfLooks: [], topShape: 'Flat', pillarAfterMm: 0, fromLeftMm: 0, xMm: 0, yMm: 0, rotationDegrees: 0, boardCount: 0, boardLengthMm: null, boardWidthMm: null }] })
  open('/site-designs/31/edit')
  expect(await screen.findByRole('textbox', { name: 'Counter name' })).toHaveValue('Bridal wall')
  expect(await unit()).toMatchObject({ shelfHeights: [700] })
})

it('a new base is chosen: the next prop goes on it, each tray is one of its own, and all can be chosen by name', async () => {
  const { user } = open()
  await wallWithShelf(user)
  await user.click(await screen.findByRole('tab', { name: 'Bases' }))
  await press(user, 'Add Low base')
  expect(screen.getByText('Tap a prop to put it on this base.')).toBeVisible()
  await press(user, 'Add Bust · Std')
  expect((await unit()).placements).toMatchObject([{ propId: 1, onBase: 1 }])
  await press(user, 'Back to this shelf')
  await user.click(await screen.findByRole('tab', { name: 'Trays' }))
  await press(user, 'Add Ring tray')
  await press(user, 'Add Ring tray')
  const list = screen.getByRole('group', { name: 'On this shelf' })
  expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual(expect.arrayContaining(['Low base', 'Bust · Std', 'Ring tray (1)', 'Ring tray (2)']))
  await user.click(within(list).getByRole('button', { name: 'Ring tray (1)' }))
  await user.click(within(screen.getByRole('region', { name: 'Chosen: Ring tray' })).getByRole('button', { name: 'Remove' }))
  expect((await unit() as unknown as { trays: object[] }).trays).toMatchObject([{ count: 1 }])
  expect(screen.getByText('Ring tray removed')).toBeVisible()
  await arrow(user) // Undo takes the message away too
  expect(screen.queryByText('Ring tray removed')).toBeNull()
})

describe('board, niche and boxes', () => {
  const all = { ...options, unitTypes: [...options.unitTypes, boardType, nicheType, caseType], colours: [{ id: 21, name: 'Navy velvet', hex: '#1F2A44', material: 'Velvet', usedFor: ['Backdrop', 'Board'], isActive: true }, { id: 22, name: 'Silver', hex: '#C0C0C0', material: 'Metal', usedFor: ['Cabinet'], isActive: true }] }
  beforeEach(() => { api.getSiteDesignOptions.mockResolvedValue(all) })

  it('a shelf is kept and put on another counter later', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Add Bust · Std')
    await press(user, 'Keep it, to use again')
    await press(user, 'Go to Shelf 2')
    await press(user, 'Use one you kept')
    await press(user, '1 × Bust · Std')
    expect(await onEach()).toEqual([[1, 0, 1], [1, 1, 1]])
    await press(user, 'Use one you kept')
    await press(user, 'Forget 1 × Bust · Std')
    expect(screen.queryByRole('button', { name: 'Use one you kept' })).toBeNull()
  })

  it('a prop goes on to a base and off it by its card', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Add Ring stand · Std')
    await user.click(await screen.findByRole('tab', { name: 'Bases' }))
    await press(user, 'Add Low base')
    await press(user, 'Tap a prop')
    await press(user, 'Low base')
    expect((await unit()).placements).toMatchObject([{ onBase: 1 }])
    await press(user, 'The shelf')
    expect((await unit()).placements).toMatchObject([{ onBase: 0 }])
  })

  it('a Dikko board has rows that take only props', async () => {
    const { user } = open()
    await press(user, 'Dikko board')
    await press(user, 'One row more')
    expect((await unit()).shelfHeights).toHaveLength(4)
    await press(user, 'Row 1')
    await press(user, 'Edit this row')
    expect(screen.getByRole('heading', { name: 'Row 1' })).toBeVisible()
    expect(screen.queryByRole('tab', { name: 'Bases' })).toBeNull()
    await press(user, 'Add Neck · Std')
    expect(await onEach()).toEqual([[3, 1, 1]])
    await press(user, 'Back to the board')
  })

  it('a niche opens at once; its shape is tapped and it is saved hanging on the wall', async () => {
    const { user } = open('/site-designs/counter/new?customerId=7')
    await press(user, 'Niche')
    await press(user, 'Add Neck · Std')
    await press(user, 'Shape and size')
    await user.click(screen.getByRole('radio', { name: 'Round arch' }))
    await user.click(screen.getByRole('radio', { name: /^Low/ }))
    await user.click(screen.getByRole('checkbox', { name: 'Spotlight in the top' }))
    await press(user, 'Save')
    await waitFor(() => expect(api.createSiteDesign).toHaveBeenCalled())
    expect(api.createSiteDesign.mock.lastCall![0].freeUnits[0]).toMatchObject({ topShape: 'RoundArch', fromFloorMm: 500, topSpotlight: true, placements: [{ propId: 3 }] })
  })

  it('what the server refuses at the curve is opened and said', async () => {
    const why = 'Touches the curve of the niche: move it to the middle or choose a smaller one.'
    api.createSiteDesign.mockRejectedValue(new ApiError(400, { title: 'Not valid', errors: { 'freeUnits[0].placements[0]': [why] } }))
    const { user } = open('/site-designs/counter/new?customerId=7')
    await press(user, 'Niche')
    await press(user, 'Add Neck · Std')
    await press(user, 'Shape and size')
    await press(user, 'Save')
    expect(await screen.findByText(new RegExp(why.slice(0, 40)))).toBeVisible()
    const card = screen.getByRole('region', { name: /^Chosen: Neck/ })
    expect(within(card).getByRole('button', { name: 'Put it in the middle', hidden: true })).toBeInTheDocument()
  })

  it('two boxes are tapped and joined, then split; a column with things asks before it goes', async () => {
    const { user } = open()
    await press(user, 'Niche counter')
    await press(user, 'Box 1')
    await press(user, 'Box 2')
    await press(user, 'Merge these boxes')
    expect(await unit()).toMatchObject({ nicheMerges: [{ columns: 2, rows: 1 }] })
    await press(user, 'Split this box')
    expect(await unit()).toMatchObject({ nicheMerges: [] })
    await arrow(user)
    await arrow(user)
    await press(user, 'Box 2')
    await press(user, /^Edit/)
    expect(screen.getByRole('heading', { name: 'Box 2 of 4' })).toBeVisible()
    await press(user, 'Add Neck · Std')
    await press(user, 'Back to the niche counter')
    await press(user, 'One column less')
    expect(await screen.findByText(/This takes away 1 × Neck/)).toBeVisible()
    await press(user, 'Remove and go on')
    expect(await unit()).toMatchObject({ nichesAcross: 1, placements: [] })
    await arrow(user)
    await press(user, 'One column less')
    await press(user, 'Put in an empty box')
    expect(await unit()).toMatchObject({ nichesAcross: 1, placements: [{ propId: 3, shelf: 1 }] })
  })

  it('a chosen prop is turned, raised and put in a row by buttons, each one Undo', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Add Neck · Std')
    await press(user, 'Tap a prop')
    const pose = async () => (await unit() as unknown as { placements: { positions: { turn?: number; raiseMm?: number }[] }[] }).placements[0]!.positions[0]
    await press(user, 'Turn 15° left')
    expect(await pose()).toMatchObject({ turn: 15 })
    expect(screen.getByLabelText('Turned')).toHaveTextContent('15° left')
    await press(user, /higher$/)
    expect(await pose()).toMatchObject({ turn: 15, raiseMm: 50 })
    await user.click(screen.getByRole('radio', { name: 'Back' }))
    expect(screen.getByRole('radio', { name: 'Back' })).toBeChecked()
    await arrow(user)
    await arrow(user)
    expect((await pose())?.raiseMm ?? 0).toBe(0)
  })

  it('one tap gives every shelf the backdrop colour, and the lines have a colour too; Undo takes it back', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Back to the counter')
    const back = screen.getByRole('radiogroup', { name: 'Backdrop colour' })
    expect(within(back).getByRole('radio', { name: 'Standard: blue' })).toBeChecked()
    await user.click(within(back).getByRole('radio', { name: 'Navy velvet' }))
    expect(await unit()).toMatchObject({ shelfLooks: [{ shelf: 0, backColourId: 21 }, { shelf: 1, backColourId: 21 }] })
    await user.click(within(screen.getByRole('radiogroup', { name: 'Gold lines and handles' })).getByRole('radio', { name: 'Silver' }))
    expect(await unit()).toMatchObject({ pillarColourId: 22 })
    await arrow(user)
    await arrow(user)
    expect(await unit()).toMatchObject({ pillarColourId: null, shelfLooks: [] })
  })

  it('the standard colour shows as it is in the picture, not faded', async () => {
    const { user } = open()
    await press(user, 'Wall counter')
    const standard = await screen.findAllByRole('radio', { name: /^Standard/ })
    for (const dot of standard) {
      expect(dot).toHaveClass('trueColour')
      expect(dot).not.toHaveClass('inherit')
    }
  })

  it('Undo after keeping a shelf forgets it again', async () => {
    const { user } = open()
    await wallWithShelf(user)
    await press(user, 'Add Neck · Std')
    await press(user, 'Keep it, to use again')
    expect(screen.getByRole('button', { name: 'Use one you kept' })).toBeVisible()
    await user.click(screen.getAllByRole('button', { name: 'Undo' }).at(-1)!)
    expect(screen.queryByRole('button', { name: 'Use one you kept' })).toBeNull()
    expect((await unit()).placements).toHaveLength(1)
  })

  it('bases and trays together show both standard colours', async () => {
    const { user } = open()
    api.getSiteDesignOptions.mockResolvedValue({ ...options, colours: [{ id: 4, name: 'Black', hex: '#111111', material: 'Velvet', usedFor: ['Board'], isActive: true }] })
    await wallWithShelf(user)
    await user.click(await screen.findByRole('tab', { name: 'Trays' }))
    await press(user, 'Add Ring tray')
    expect(within(screen.getByRole('radiogroup', { name: 'Tray colour' })).getAllByRole('radio')).toHaveLength(2)
    await user.click(screen.getByRole('tab', { name: 'Bases' }))
    await press(user, 'Add Low base')
    expect(within(screen.getByRole('radiogroup', { name: 'Base and tray colour' })).getByRole('radio', { name: /Standard: cream base, blue tray$/ })).toBeVisible()
  })

  it('a ready-made counter says that it is for everyone', async () => {
    const made = answer({ floorName: 'Bridal wall', customerId: null, leadId: null, themeId: null, walls: [], assignedToId: 2, notes: null, showroomId: null, freeUnits: [{ ...wallType, id: 5, unitTypeId: 1, code: null, shelfHeights: [700], placements: [], bases: [], trays: [], shelfLooks: [], topShape: 'Flat', pillarAfterMm: 0, fromLeftMm: 0, xMm: 0, yMm: 0, rotationDegrees: 0, boardCount: 0, boardLengthMm: null, boardWidthMm: null }] } as unknown as ShopDesignInput)
    api.getSiteDesign.mockResolvedValue({ ...made, partyName: '', isShared: true })
    open('/site-designs/31/edit')
    expect(await screen.findByText(/Ready-made, for everyone/)).toBeVisible()
  })
})

it('"Use the newer one" opens it as the counter editor does: each tray on its own', async () => {
  const saved = answer({ floorName: 'Bridal wall', customerId: 7, leadId: null, themeId: null, walls: [], assignedToId: 2, notes: null, showroomId: null, freeUnits: [{ ...wall(), id: 5, shelfHeights: [700]}] } as unknown as ShopDesignInput)
  const tray = { ...trayType, id: 9, trayTypeId: trayType.id, shelf: 0, onBase: 0, count: 2, standing: false, fromLeftMm: 100, fromFrontMm: 30, positions: null, colourId: null, padColourId: null }
  const theirs = { ...saved, version: 5, freeUnits: saved.freeUnits.map((u) => ({ ...u, trays: [tray] })) }
  api.getSiteDesign.mockResolvedValueOnce(saved).mockResolvedValue(theirs)
  api.updateSiteDesign.mockRejectedValue(new ApiError(409, {}))
  const { user } = open('/site-designs/31/edit')
  await press(user, 'One shelf more')
  await press(user, 'Save')
  await press(user, 'Use the newer one')
  await waitFor(async () => expect(await unit()).toMatchObject({ trays: [{ count: 1 }, { count: 1 }] }))
})

it('while "Save mine" is on its way nothing can be changed or saved again', async () => {
  const saved = answer({ floorName: 'Bridal wall', customerId: 7, leadId: null, themeId: null, walls: [], assignedToId: 2, notes: null, showroomId: null, freeUnits: [{ ...wall(), id: 5, shelfHeights: [700]}] } as unknown as ShopDesignInput)
  api.getSiteDesign.mockResolvedValueOnce(saved).mockResolvedValue({ ...saved, version: 5 })
  const { user } = open('/site-designs/31/edit')
  await press(user, 'One shelf more')
  let done: (saved: ShopDesign) => void = () => {}
  api.updateSiteDesign.mockRejectedValueOnce(new ApiError(409, {})).mockImplementation(() => new Promise((r) => { done = r }))
  await press(user, 'Save')
  await press(user, 'Save mine')
  await waitFor(() => expect(api.updateSiteDesign).toHaveBeenCalledTimes(2))
  expect(screen.getByTestId('scene').closest('[inert]')).not.toBeNull()
  fireEvent.submit(screen.getByTestId('scene').closest('form')!)
  await new Promise((r) => setTimeout(r, 50))
  expect(api.updateSiteDesign).toHaveBeenCalledTimes(2)
  done({ ...saved, version: 6 })
  await waitFor(() => expect(screen.getByTestId('scene').closest('[inert]')).toBeNull())
})
