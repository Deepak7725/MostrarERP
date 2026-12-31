import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../../shared/api/http'
import { ToastProvider } from '../../../shared/ui'
import { setLengthUnit } from '../../../shared/length/lengthUnit'
import type { ShopDesign } from '../siteDesignsApi'
import { JoinPage } from './JoinPage'
import { ChangePartyPage, CopyCounterPage } from './PartyPages'
import { addPiece, copyName, MAX_PIECES, piecesFrom, piecesTotal } from './pieces'
import { ReadyCountersPage } from './ReadyCountersPage'

const api = vi.hoisted(() => ({
  getSiteDesign: vi.fn(), getSiteDesigns: vi.fn(), getSiteDesignOptions: vi.fn(), copySiteDesign: vi.fn(), joinSiteDesigns: vi.fn(), joinIntoSiteDesign: vi.fn(), updateSiteDesign: vi.fn(), deleteSiteDesign: vi.fn(),
}))
const rights = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock('../siteDesignsApi', async (real) => ({ ...(await real<typeof import('../siteDesignsApi')>()), ...api }))
vi.mock('../../auth/permissions', async (real) => ({ ...(await real<typeof import('../../auth/permissions')>()), usePermission: (_: string, action: string) => rights.list.includes(action) }))
vi.mock('../../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('../../crm/customersApi', async (real) => ({ ...(await real<typeof import('../../crm/customersApi')>()), getCustomers: async () => ({ items: [{ id: 8, businessName: 'Devi Gold' }], total: 1 }) }))

const design = (id: number, more: object = {}) => ({
  id, number: `SD/${id}`, revision: 'A', version: 3, status: 'Draft', isCounter: true, isShared: false, customerId: 7, leadId: null, showroomId: 4, partyName: 'Sri Lakshmi', floorName: 'Bridal wall',
  canEdit: true, walls: [], freeUnits: [], revisions: [], ...more,
}) as unknown as ShopDesign
const all: Record<number, ShopDesign> = {
  1: design(1),
  2: design(2, { floorName: 'Ring case' }),
  5: design(5, { floorName: 'Classic', isShared: true, customerId: null, partyName: '' }),
  9: design(9, { floorName: 'Ground floor', isCounter: false, partyName: 'Joy Jewels', customerId: 6 }),
}

function open(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([
    { path: '/site-designs/join', element: <JoinPage /> }, { path: '/site-designs/ready', element: <ReadyCountersPage /> },
    { path: '/site-designs/:id/copy', element: <CopyCounterPage /> }, { path: '/site-designs/:id/customer', element: <ChangePartyPage /> }, { path: '*', element: <p>Elsewhere</p> },
  ], { initialEntries: [path] })
  render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
  return { router, user: userEvent.setup() }
}
const button = (name: string | RegExp) => screen.findByRole('button', { name })

beforeEach(() => {
  rights.list = ['create', 'edit', 'delete']
  Object.values(api).forEach((f) => f.mockReset())
  api.getSiteDesignOptions.mockResolvedValue({ unitTypes: [] })
  api.getSiteDesign.mockImplementation(async (id: number) => all[id])
  api.getSiteDesigns.mockImplementation(async ({ kind }: { kind: string }) => {
    const items = Object.values(all).filter((d) => (kind === 'shared' ? d.isShared : kind === 'shops' ? !d.isCounter : d.isCounter && !d.isShared))
    return { items, total: items.length }
  })
})

describe('the chosen pieces', () => {
  it('count up and down, leave at none, and stop at the server’s limits', () => {
    expect(addPiece(addPiece([], 1, 1), 1, 1)).toEqual([{ designId: 1, count: 2 }])
    expect(addPiece([{ designId: 1, count: 1 }], 1, -1)).toEqual([])
    expect(addPiece([{ designId: 1, count: 50 }], 1, 1)).toEqual([{ designId: 1, count: 50 }])
    const full = [{ designId: 1, count: 50 }, { designId: 2, count: 50 }]
    expect(piecesTotal(addPiece(full, 3, 1))).toBe(MAX_PIECES)
    expect(piecesFrom('12,12,x,-1,15')).toEqual([{ designId: 12, count: 1 }, { designId: 15, count: 1 }])
  })

  it('a copy keeps its name unless the customer has one called so', () => {
    expect(copyName('Bridal wall', ['Ring case'])).toBe('Bridal wall')
    expect(copyName('Bridal wall', ['bridal wall'])).not.toBe('Bridal wall')
  })
})

describe('putting counters in a shop (task K.6)', () => {
  it('any mix and number becomes a new shop; the same try again sends the same key', async () => {
    api.joinSiteDesigns.mockRejectedValueOnce(new ApiError(0, { detail: 'The server could not be reached.' })).mockResolvedValue(all[9])
    const { router, user } = open('/site-designs/join')
    await user.click(await button('Add Bridal wall'))
    expect(await button('One Bridal wall more')).toHaveFocus()
    await user.keyboard('{Enter}')
    await user.click(await button('Add Ring case'))
    await user.click(await button('Put them in one shop'))
    await user.click(await button('New shop for Sri Lakshmi'))
    await screen.findByText('The server could not be reached.')
    await user.click(await button('New shop for Sri Lakshmi'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/site-designs/9/edit'))
    const [first, second] = api.joinSiteDesigns.mock.calls.map(([input]) => input)
    expect(first).toMatchObject({ customerId: 7, leadId: null, pieces: [{ designId: 1, count: 2 }, { designId: 2, count: 1 }] })
    expect(second).toEqual(first)
  })

  it('into the shop it came from, with its version; a shop changed meanwhile is looked at first', async () => {
    api.joinIntoSiteDesign.mockRejectedValue(new ApiError(409, { detail: 'Changed.', code: 'stale' }))
    const { user } = open('/site-designs/join?shop=9')
    await user.click(await button('Add Bridal wall'))
    await user.click(await button('Put them in this shop'))
    expect(await button('Look at the shop')).toBeVisible()
    expect(api.joinIntoSiteDesign).toHaveBeenCalledWith(9, { version: 3, pieces: [{ designId: 1, count: 1 }] })
    expect(within(screen.getByRole('group', { name: 'How many Bridal wall' })).getByText('1')).toBeVisible()
  })

  it('a shop that does not open says so, and can be tried again', async () => {
    api.getSiteDesign.mockImplementation(async (id: number) => { if (id === 9) throw new ApiError(0, {}); return all[id] })
    const { user } = open('/site-designs/join?pieces=1')
    await user.click(await button('Put them in one shop'))
    await user.click(await button('A shop I started'))
    await user.click(await button(/Joy Jewels/))
    await screen.findByText('Could not open that shop')
    api.getSiteDesign.mockImplementation(async (id: number) => all[id])
    await user.click(await button('Try again'))
    expect(await button('Put them in Joy Jewels, Ground floor')).toBeEnabled()
  })

  it('a lead that became a customer: its older counters and the new ones are one customer’s', async () => {
    all[3] = design(3, { floorName: 'Old case', leadId: 12 })
    api.joinSiteDesigns.mockResolvedValue(all[9])
    const { user } = open('/site-designs/join?pieces=1,3')
    await waitFor(async () => expect(await button('Put them in one shop')).toBeEnabled())
    await user.click(await button('Put them in one shop'))
    await user.click(await button('New shop for Sri Lakshmi'))
    await waitFor(() => expect(api.joinSiteDesigns).toHaveBeenCalledWith(expect.objectContaining({ customerId: 7, leadId: null })))
  })

  it('Enter in the search box only searches', async () => {
    const { user } = open('/site-designs/join?shop=9&pieces=1')
    await waitFor(async () => expect(await button('Put them in this shop')).toBeEnabled())
    await user.type(await screen.findByRole('searchbox'), 'bridal{Enter}')
    expect(api.joinIntoSiteDesign).not.toHaveBeenCalled()
  })

  it('without the right there is no page', async () => {
    rights.list = []
    open('/site-designs/join')
    expect(await screen.findByText(/don.t have access/)).toBeVisible()
  })
})

describe('ready-made counters (task K.4)', () => {
  it('a tap copies one for a customer; the first is not saved', async () => {
    api.copySiteDesign.mockResolvedValue(design(31, { partyName: 'Devi Gold', customerId: 8 }))
    const { router, user } = open('/site-designs/ready')
    await user.click(await button('Copy Classic'))
    await user.click(await button(/Devi Gold/))
    await user.click(await button('Save for Devi Gold'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/site-designs/31/edit'))
    expect(api.copySiteDesign).toHaveBeenCalledWith(5, expect.objectContaining({ customerId: 8, leadId: null, showroomId: null, floorName: 'Classic' }))
    expect(api.updateSiteDesign).not.toHaveBeenCalled()
  })

  it('the last one of the last page removed: the page before it is shown', async () => {
    let total = 13
    api.deleteSiteDesign.mockImplementation(async () => { total = 12 })
    api.getSiteDesigns.mockImplementation(async ({ page }: { page: number }) => ({ total, items: page === 1 ? [{ ...all[5], id: 100, floorName: 'First page' }] : total === 13 ? [all[5]] : [] }))
    const { user } = open('/site-designs/ready')
    await user.click(await button(/^Next/))
    await screen.findByRole('link', { name: 'Classic' })
    screen.getByRole('button', { name: /Classic/, expanded: false }).focus()
    await user.keyboard('{Enter}')
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }))
    await user.click(await button('Remove'))
    expect(await screen.findByRole('link', { name: 'First page' })).toBeVisible()
  })

  it('a card shows the size in the unit chosen, with Edit and Copy in sight', async () => {
    api.getSiteDesign.mockResolvedValue(design(5, { freeUnits: [{ widthMm: 1500, heightMm: 1050, depthMm: 500 }], isCounter: false })) // no picture here
    setLengthUnit('cm')
    const { router, user } = open('/site-designs/ready')
    expect(await screen.findByText('150 × 105 × 50 cm')).toBeVisible()
    expect(await button('Copy Classic')).toBeVisible()
    await user.click(await button('Edit Classic'))
    expect(router.state.location.pathname).toBe('/site-designs/5/edit')
    setLengthUnit('mm')
  })

  it('who may only look has no buttons', async () => {
    rights.list = []
    open('/site-designs/ready')
    expect(await screen.findByRole('link', { name: 'Classic' })).toBeVisible()
    expect(screen.queryByRole('button', { name: /^Copy|^Edit|More|Put counters/ })).toBeNull()
  })
})

it('a counter of a lead that became a customer is copied for the customer again', async () => {
  api.getSiteDesign.mockResolvedValue(design(3, { leadId: 12 }))
  api.copySiteDesign.mockResolvedValue(design(31))
  const { user } = open('/site-designs/3/copy')
  await user.click(await button('For Sri Lakshmi again'))
  await waitFor(() => expect(api.copySiteDesign).toHaveBeenCalledWith(3, expect.objectContaining({ customerId: 7, leadId: null, showroomId: 4 })))
})

it('change customer to the one it already has changes nothing, also when it began with a lead', async () => {
  api.getSiteDesign.mockResolvedValue(design(3, { leadId: 12, customerId: 8, partyName: 'Devi Gold' }))
  const { router, user } = open('/site-designs/3/customer')
  await user.click(await button(/Devi Gold/))
  await user.click(await button('Use Devi Gold'))
  await waitFor(() => expect(router.state.location.pathname).toBe('/site-designs/3'))
  expect(api.updateSiteDesign).not.toHaveBeenCalled()
})

it('change customer sends the whole design with its version, without the old showroom', async () => {
  api.updateSiteDesign.mockResolvedValue(design(1, { partyName: 'Devi Gold', customerId: 8 }))
  const { router, user } = open('/site-designs/1/customer')
  expect(await screen.findByText(/Notes and files move with it\./)).toBeVisible()
  await user.click(await button(/Devi Gold/))
  await user.click(await button('Use Devi Gold'))
  await waitFor(() => expect(router.state.location.pathname).toBe('/site-designs/1'))
  expect(api.updateSiteDesign).toHaveBeenCalledWith(1, expect.objectContaining({ version: 3, customerId: 8, leadId: null, showroomId: null, floorName: 'Bridal wall' }))
})
