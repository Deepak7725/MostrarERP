import { expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '../../shared/ui'
import { SiteDesignPage } from './SiteDesignPage'
import type { ShopDesign } from './siteDesignsApi'

const api = vi.hoisted(() => ({ getSiteDesign: vi.fn(), getSiteDesignOptions: vi.fn() }))
vi.mock('./siteDesignsApi', async (real) => ({ ...(await real<typeof import('./siteDesignsApi')>()), ...api }))
vi.mock('../auth/permissions', async (real) => ({ ...(await real<typeof import('../auth/permissions')>()), usePermission: () => true, useWho: () => () => 'the Owner' }))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2 }) }))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))
vi.mock('./counter/CounterView', () => ({ CounterView: () => <p>3D picture</p>, CounterFacts: () => null })) // no WebGL here

const LINK = /Their own link goes with the quotation/
const design = (more: object) => ({
  id: 9, number: 'SD/0009', revision: 'A', version: 1, status: 'Draft', isCounter: true, isShared: false, customerId: 7, leadId: null, partyName: 'Bhima', floorName: 'Wall counter 2', assignedTo: 'Ravi', quotation: null,
  walls: [], freeUnits: [{ id: 1, unitTypeId: 1, widthMm: 600, heightMm: 600, depthMm: 450, baseHeightMm: 0, shelfHeights: [], placements: [], bases: [], trays: [] }], revisions: [], canEdit: true, canMakeQuotation: false, canRevise: true, canMarkShown: true, canDelete: true, canChangeParty: false,
  createdAtUtc: '2026-12-31T05:00:00Z', updatedAtUtc: '2026-12-31T05:00:00Z', ...more,
}) as unknown as ShopDesign

function open(path: string, more: object = {}) {
  api.getSiteDesign.mockResolvedValue(design(more))
  api.getSiteDesignOptions.mockResolvedValue({ unitTypes: [], themes: [], statuses: [] })
  const router = createMemoryRouter([{ path: '/site-designs/:id', element: <SiteDesignPage /> }], { initialEntries: [path] })
  render(<QueryClientProvider client={new QueryClient()}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
}

it('Show to customer goes straight to the picture, and says how the customer gets a link', async () => {
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  open('/site-designs/9#show')
  expect(await screen.findByText(LINK)).toBeVisible()
  await waitFor(() => expect(scroll).toHaveBeenCalled())
  expect(scroll.mock.contexts[0]).toHaveTextContent('3D picture')
})

it('a design with a quotation does not say so; nothing scrolls by itself', async () => {
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  open('/site-designs/9', { quotation: { id: 3, number: 'QT/0003', versionNumber: 1, status: 'Sent' } })
  expect(await screen.findByText('3D picture')).toBeVisible()
  expect(screen.queryByText(LINK)).toBeNull()
  expect(scroll).not.toHaveBeenCalled()
})
