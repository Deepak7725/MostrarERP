import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ALL_PAGES } from '../../app/nav'
import { SectionTabs } from '../../app/shell/SectionTabs'
import { SidebarNav } from '../../app/shell/SidebarNav'
import { PERMISSIONS_KEY, SCREENS, type DataScope, type PermissionAction, type Permissions, formAction } from './permissions'
import { ScreenGate } from './ScreenGate'

// The starting rights from the API's Application/Permissions.cs (spec §2.4), as /api/auth/permissions sends them.
const grant = (actions: PermissionAction[], scope: DataScope = 'All') => ({ actions, scope })

const base = { isSuperAdmin: false, isFullAccess: false, canSeeCost: false, maxDiscountPercent: 0, poApprovalLimit: 0, offScreens: [] as string[] }

const salesperson: Permissions = {
  ...base,
  maxDiscountPercent: 5,
  screens: {
    [SCREENS.dashboard]: grant(['view'], 'Own'),
    [SCREENS.leads]: grant(['view', 'create', 'edit'], 'Own'),
    [SCREENS.followUps]: grant(['view', 'create', 'edit'], 'Own'),
    [SCREENS.customers]: grant(['view', 'create', 'edit'], 'Own'),
    [SCREENS.siteDesigns]: grant(['view', 'create', 'edit'], 'Own'),
    [SCREENS.siteDesignBackdrops]: grant(['create']),
    [SCREENS.siteDesignLibraries]: grant(['view']),
    [SCREENS.quotations]: grant(['view', 'create', 'edit', 'print'], 'Own'),
    [SCREENS.orders]: grant(['view', 'create', 'edit'], 'Own'),
    [SCREENS.jobCards]: grant(['view'], 'Own'),
    [SCREENS.productionBoard]: grant(['view'], 'Own'),
    [SCREENS.dispatch]: grant(['view'], 'Own'),
    [SCREENS.invoices]: grant(['view'], 'Own'),
    [SCREENS.receipts]: grant(['view'], 'Own'),
    [SCREENS.outstanding]: grant(['view'], 'Own'),
    [SCREENS.products]: grant(['view']),
    [SCREENS.reports]: grant(['view'], 'Own'),
  },
}

const accounts: Permissions = {
  ...base,
  canSeeCost: true,
  screens: {
    [SCREENS.dashboard]: grant(['view']),
    [SCREENS.leads]: grant(['view']),
    [SCREENS.followUps]: grant(['view']),
    [SCREENS.customers]: grant(['view']),
    [SCREENS.siteDesigns]: grant(['view']),
    [SCREENS.quotations]: grant(['view']),
    [SCREENS.orders]: grant(['view']),
    [SCREENS.materials]: grant(['view']),
    [SCREENS.purchaseOrders]: grant(['view']),
    [SCREENS.goodsReceipts]: grant(['view']),
    [SCREENS.dispatch]: grant(['view']),
    [SCREENS.invoices]: grant(['view', 'create', 'edit', 'delete', 'export', 'print']),
    [SCREENS.receipts]: grant(['view', 'create', 'edit', 'delete', 'export', 'print']),
    [SCREENS.outstanding]: grant(['view', 'export', 'print']),
    [SCREENS.supplierBills]: grant(['view', 'create', 'edit', 'delete', 'export']),
    [SCREENS.expenses]: grant(['view', 'create', 'edit', 'delete', 'export']),
    [SCREENS.products]: grant(['view']),
    [SCREENS.reports]: grant(['view']),
  },
}

const owner: Permissions = {
  ...base,
  isFullAccess: true,
  canSeeCost: true,
  maxDiscountPercent: null,
  poApprovalLimit: null,
  screens: Object.fromEntries(Object.values(SCREENS).map((key) => [key, grant(['view'])])),
}

const superAdmin: Permissions = { ...base, isSuperAdmin: true, screens: {} }

beforeEach(() => {
  // Nothing should reach the network: the permissions are already in the cache.
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 500 })))
})
afterEach(() => vi.unstubAllGlobals())

function renderWith(permissions: Permissions, path: string, routes: Parameters<typeof createMemoryRouter>[0]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  queryClient.setQueryData(PERMISSIONS_KEY, permissions)
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </QueryClientProvider>,
  )
}

function menuFor(permissions: Permissions): string[] {
  renderWith(permissions, '/', [{ path: '*', element: <SidebarNav /> }])
  const menu = screen.getByRole('navigation', { name: 'Main' })
  return within(menu)
    .getAllByRole('link')
    .map((link) => link.textContent ?? '')
}

describe('menu by role (task 0.6)', () => {
  it('Salesperson sees sales screens and nothing of purchase, expenses, website or settings', () => {
    const menu = menuFor(salesperson)
    expect(menu).toEqual([
      'Dashboard', 'Leads', 'Follow-ups', 'Customers', 'Site designs', 'Quotations', 'Orders', 'Catalogue', 'Production', 'Money in', 'Reports',
    ])
  })

  it('Accounts sees finance in full and no production', () => {
    const menu = menuFor(accounts)
    expect(menu).toHaveLength(13)
    expect(menu).toEqual(expect.arrayContaining(['Stock & buying', 'Money in', 'Money out']))
    expect(menu).not.toContain('Settings')
    expect(screen.getByRole('link', { name: 'Production' })).toHaveAttribute('href', '/dispatch') // the only page of it they may see
  })

  it('Owner sees every business page and Settings, but not System', () => {
    const menu = menuFor(owner)
    expect(menu).toContain('Settings')
    expect(menu).not.toContain('System')
    expect(menu).toHaveLength(14) // 27 before task G.7
  })

  it('Super Admin sees System only', () => {
    expect(menuFor(superAdmin)).toEqual(['System'])
  })

  it('a module switched off by our team leaves even the Owner’s menu (task 0.12)', () => {
    const inventory: string[] = [SCREENS.materials, SCREENS.suppliers, SCREENS.purchaseOrders, SCREENS.goodsReceipts]
    const menu = menuFor({
      ...owner,
      screens: Object.fromEntries(Object.entries(owner.screens).filter(([key]) => !inventory.includes(key))),
      offScreens: inventory,
    })
    expect(menu).not.toContain('Stock & buying')
    expect(menu).toContain('Quotations')
  })

  it('a record keeps its menu item lit', () => {
    renderWith(owner, '/invoices/7', [{ path: '*', element: <SidebarNav /> }])
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('Money in')
  })
})

describe('tabs of a menu item (task G.7)', () => {
  const tabsAt = (permissions: Permissions, path: string) => {
    renderWith(permissions, path, [{ path: '*', element: <SectionTabs /> }])
    return screen.queryAllByRole('link').map((l) => l.textContent)
  }

  it('shows the pages the person may open, with this one marked', () => {
    expect(tabsAt(salesperson, '/receipts')).toEqual(['Outstanding', 'Invoices', 'Receipts'])
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('Receipts')
  })
  it('stays above the sections of Settings and the Design library', () => expect(tabsAt(owner, '/settings/tax')).toEqual(['Settings', 'Data import']))
  it('is gone on a record', () => expect(tabsAt(owner, '/invoices/7')).toEqual([]))
  it('is gone when there is only one page to see', () => expect(tabsAt(accounts, '/dispatch')).toEqual([]))
  it('is gone on a page of its own', () => expect(tabsAt(owner, '/leads')).toEqual([]))

  it('no page was lost: every address of before still has its route', () => {
    expect(ALL_PAGES.map((p) => p.path).sort()).toEqual([
      '/', '/credit-notes', '/customers', '/design-library', '/dispatch', '/expenses', '/follow-ups', '/goods-receipts', '/import', '/invoices',
      '/job-cards', '/leads', '/materials', '/orders', '/outstanding', '/payables', '/production', '/products', '/purchase-orders', '/quotations',
      '/receipts', '/reports', '/settings', '/site-designs', '/supplier-bills', '/supplier-payments', '/suppliers', '/system',
    ])
  })
})

describe('ScreenGate', () => {
  const item = { path: '/materials', screens: [SCREENS.materials] }

  it('shows the page to someone allowed to view it', () => {
    renderWith(accounts, '/materials', [{ path: '/materials', element: <ScreenGate item={item}>Materials page</ScreenGate> }])
    expect(screen.getByText('Materials page')).toBeInTheDocument()
  })

  it('says "switched off" when the module is off, even for the Owner', () => {
    const off: Permissions = { ...owner, screens: {}, offScreens: [SCREENS.materials] }
    renderWith(off, '/materials', [{ path: '/materials', element: <ScreenGate item={item}>Materials page</ScreenGate> }])
    expect(screen.queryByText('Materials page')).not.toBeInTheDocument()
    expect(screen.getByText('This module is switched off')).toBeInTheDocument()
  })

  it('shows "no access" to anyone else, even when opened from a link', () => {
    renderWith(salesperson, '/materials', [{ path: '/materials', element: <ScreenGate item={item}>Materials page</ScreenGate> }])
    expect(screen.queryByText('Materials page')).not.toBeInTheDocument()
    expect(screen.getByText("You don't have access to this page")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to the dashboard' })).toHaveAttribute('href', '/')
  })

  it('needs Create for an Add page and Edit for an Edit page, not only View (role test, 30 Nov 2026)', () => {
    expect([formAction('/materials/new'), formAction('/materials/3/edit'), formAction('/products/price-update'), formAction('/materials/3')])
      .toEqual(['create', 'edit', 'edit', null])
    renderWith(accounts, '/materials/new', [{ path: '/materials/new', element: <ScreenGate item={item}>Add material</ScreenGate> }])
    expect(screen.queryByText('Add material')).not.toBeInTheDocument()
    expect(screen.getByText("You don't have access to this page")).toBeInTheDocument()
  })

  it('opens an Add page for someone who may create there', () => {
    renderWith(owner, '/materials/new', [{ path: '/materials/new', element: <ScreenGate item={item}>Add material</ScreenGate> }])
    expect(screen.getByText('Add material')).toBeInTheDocument()
  })

  it('sends the Super Admin from the dashboard to System', () => {
    renderWith(superAdmin, '/', [
      { path: '/', element: <ScreenGate item={{ path: '/', screens: [SCREENS.dashboard] }}>Dashboard</ScreenGate> },
      { path: '/system', element: <p>System page</p> },
    ])
    expect(screen.getByText('System page')).toBeInTheDocument()
  })

  describe('someone without the dashboard', () => {
    const buyer: Permissions = { ...base, screens: { [SCREENS.materials]: grant(['view']) } }
    const home = { path: '/', element: <ScreenGate item={{ path: '/', screens: [SCREENS.dashboard] }}>Dashboard</ScreenGate> }
    const noEntry = { path: '/leads', element: <ScreenGate item={{ path: '/leads', screens: [SCREENS.leads] }}>Leads page</ScreenGate> }

    it('is sent from there to their own first page', () => {
      renderWith(buyer, '/', [home, { path: '/materials', element: <p>Materials page</p> }])
      expect(screen.getByText('Materials page')).toBeInTheDocument()
    })

    it('gets a button that names that page', () => {
      renderWith(buyer, '/leads', [noEntry])
      expect(screen.getByRole('link', { name: 'Go to Materials' })).toHaveAttribute('href', '/materials')
    })

    it('and no button when no page is theirs', () => {
      renderWith({ ...base, screens: {} }, '/', [home])
      expect(screen.getByText("You don't have access to this page")).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /^Go to/ })).toBeNull()
    })
  })
})
