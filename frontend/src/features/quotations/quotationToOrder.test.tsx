import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '../../shared/api/http'
import { ToastProvider } from '../../shared/ui'
import { ConvertLeadPage } from '../crm/CustomerFormPage'
import { QuotationPage } from './QuotationPage'
import { noPriceWarning, returnQuotationId, type Quotation, type QuotationLine } from './quotationsApi'

const api = vi.hoisted(() => ({ getQuotation: vi.fn(), actOnQuotation: vi.fn(), getQuotationShare: vi.fn() }))
const orders = vi.hoisted(() => ({ convertToOrder: vi.fn() }))
const crm = vi.hoisted(() => ({ convertLead: vi.fn(), findCustomerMatches: vi.fn() }))
const lead = vi.hoisted(() => ({ status: 'New' }))
const rights = vi.hoisted(() => ({ order: true, designs: true }))
const manual = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock('./quotationsApi', async (real) => ({ ...(await real<typeof import('./quotationsApi')>()), ...api, getQuotationOptions: async () => ({ statuses: [], doers: { edit: 'Salesperson', approve: 'the Owner', order: 'Salesperson' } }) }))
vi.mock('../orders/ordersApi', async (real) => ({ ...(await real<typeof import('../orders/ordersApi')>()), ...orders }))
vi.mock('./designsApi', async (real) => ({ ...(await real<typeof import('./designsApi')>()), getDesigns: async () => ({ items: manual.items }) }))
vi.mock('./DesignPanel', () => ({ DesignPanel: () => <p>Design revisions</p> }))
vi.mock('../../shared/records/RecordPanels', () => ({ RecordActivity: () => null, RecordAttachments: () => null }))
vi.mock('../crm/leadsApi', async (real) => ({
  ...(await real<typeof import('../crm/leadsApi')>()),
  getLead: async () => ({ id: 4, number: 'LD/0004', businessName: 'Sri Lakshmi', contactName: 'Mr Raju', mobile: '9847012345', city: 'Coimbatore', stateCode: '33', assignedToId: 2, version: 1, ...lead }),
}))
vi.mock('../crm/customersApi', async (real) => ({
  ...(await real<typeof import('../crm/customersApi')>()), ...crm, getCustomerOptions: async () => ({ people: [], canAssign: false, defaultStateCode: '33' }),
}))
vi.mock('../auth/useSession', () => ({ useSession: () => ({ id: 2, fullName: 'Lakshmi' }) }))
vi.mock('../auth/permissions', async (real) => ({
  ...(await real<typeof import('../auth/permissions')>()), usePermission: (screenKey: string) => screenKey === 'sales.order' ? rights.order : screenKey !== SITE_DESIGNS || rights.designs,
}))

const SITE_DESIGNS = 'design.site'
const linked = { id: 9, number: 'SD/0001', revision: 'B', newestId: 9, newestRevision: 'B', changed: false, canUpdate: false }
const line = (rate: number, productVariantId: number | null = null) => ({ description: 'Tray', quantity: 1, rate, productVariantId, gstPercent: 18, taxable: rate }) as QuotationLine
const quotation = (more: Partial<Quotation> = {}) => ({
  id: 3, number: 'QT/0003', versionNumber: 2, customerId: null, leadId: 4, partyName: 'Sri Lakshmi', partyCode: 'LD/0004', placeOfSupply: '33', quoteDate: '2026-12-20', validTill: '2027-01-10',
  createdAtUtc: '2026-12-20T05:00:00Z', approvedDiscountPercent: null, status: 'Approved', lines: [line(100)], charges: [], versions: [], shopDesign: null, version: 5,
  totals: { gross: 100, discount: 0, taxable: 100, cgst: 9, sgst: 9, igst: 0, roundOff: 0, grandTotal: 118, isInterState: false, amountInWords: '', highestDiscountPercent: 0 },
  canRevise: true, orderId: null, ...more,
}) as unknown as Quotation

function open(path: string) {
  const router = createMemoryRouter([
    { path: '/quotations/:id', element: <QuotationPage /> }, { path: '/leads/:id/convert', element: <ConvertLeadPage /> }, { path: '*', element: <p>Elsewhere</p> },
  ], { initialEntries: [path] })
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  )
  return { unmount, router, user: userEvent.setup(), at: () => router.state.location.pathname + router.state.location.search }
}
const box = () => screen.findByRole('dialog', { name: 'Convert to order' })
const yesBox = () => screen.findByRole('dialog', { name: 'Customer said yes' })

beforeEach(() => {
  ;[...Object.values(api), ...Object.values(crm), ...Object.values(orders)].forEach((f) => f.mockReset())
  rights.order = true
  rights.designs = true
  manual.items = []
  lead.status = 'New'
  api.getQuotation.mockResolvedValue(quotation())
  crm.findCustomerMatches.mockResolvedValue([])
  crm.convertLead.mockImplementation(async () => {
    lead.status = 'Won'
    api.getQuotation.mockResolvedValue(quotation({ customerId: 8, version: 6 }))
    return { customerId: 8, code: 'CU/0008' }
  })
})

describe('a lead’s quotation becomes an order without a detour', () => {
  const toForm = async () => {
    const page = open('/quotations/3')
    await page.user.click(await screen.findByRole('button', { name: 'Convert to order' }))
    await page.user.click(within(await box()).getByRole('button', { name: 'Add customer details' }))
    expect(page.at()).toBe('/leads/4/convert?quotationId=3')
    return page
  }
  const fill = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(await screen.findByRole('textbox', { name: /Address line 1/ }), '12 Raja Street')
    await user.click(screen.getByRole('button', { name: 'Convert to customer' }))
  }

  it('a new customer: back on the quotation, the box open and ready', async () => {
    const { user, at } = await toForm()
    await fill(user)
    expect(await within(await box()).findByRole('button', { name: 'Make order' })).toBeEnabled()
    expect(screen.queryByText(/still on a lead/)).toBeNull()
    expect(at()).toBe('/quotations/3')
    await user.click(within(await box()).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('an existing customer: the same', async () => {
    crm.findCustomerMatches.mockResolvedValue([{ id: 8, code: 'CU/0008', businessName: 'Sri Lakshmi', matchedOn: 'Mobile', isActive: true, canOpen: true, assignedTo: null }])
    const { user, at } = await toForm()
    await fill(user)
    await user.click(await screen.findByRole('button', { name: 'Link lead to this customer' }))
    expect(within(await box()).getByRole('button', { name: 'Make order' })).toBeEnabled()
    expect(crm.convertLead.mock.lastCall![1]).toMatchObject({ existingCustomerId: 8 })
    expect(at()).toBe('/quotations/3')
  })

  it('Cancel goes back to the quotation with no box', async () => {
    const { user, at } = await toForm()
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(await screen.findByRole('button', { name: 'Convert to order' })).toBeInTheDocument()
    expect(at()).toBe('/quotations/3')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each(['', '?quotationId=../users'])('without a good marker (%s) it opens the customer as before', async (marker) => {
    const { user, at } = open(`/leads/4/convert${marker}`)
    await fill(user)
    await waitFor(() => expect(at()).toBe('/customers/8'))
  })

  it.each([
    ['above the discount limit', { status: 'Draft', canSend: true, needsApproval: true, customerId: 8 }, true],
    ['still on a lead', {}, true],
    ['no right to make orders', { customerId: 8 }, false],
  ] as [string, Partial<Quotation>, boolean][])('the marker does not open the box: %s', async (_, more, mayOrder) => {
    rights.order = mayOrder
    api.getQuotation.mockResolvedValue(quotation(more))
    const { at } = open('/quotations/3?convert=1')
    await screen.findByRole('button', { name: 'PDF' })
    await waitFor(() => expect(at()).toBe('/quotations/3'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('takes only a positive whole number from the address', () => {
    const read = (id: string) => returnQuotationId(new URLSearchParams({ quotationId: id }))
    expect(read('3')).toBe(3)
    expect(['', '0', '-3', '3.5', '1e3', ' 3', '3/edit', '//evil.example', '99999999999999999999'].map(read)).toEqual(Array(9).fill(null))
    expect(returnQuotationId(new URLSearchParams())).toBeNull()
  })
})

describe('lines without a price', () => {
  it('counts them and says what to do', () => {
    const draft = { status: 'Draft', canEdit: true, canRevise: false } as const
    expect(noPriceWarning({ ...draft, lines: [line(10)] })).toBeNull()
    expect(noPriceWarning({ ...draft, lines: [line(0), line(10)] })).toEqual({ title: '1 line has no price', children: 'Use Edit to add it here.' })
    expect(noPriceWarning({ status: 'Sent', canEdit: false, canRevise: true, lines: [line(0), line(0, 7)] }))
      .toEqual({ title: '2 lines have no price', children: 'Set the price in Products, then use Revise to add it in a new version.' })
    expect(noPriceWarning({ status: 'PendingApproval', canEdit: false, canRevise: false, lines: [line(0)] })?.children).toMatch(/after the Owner/)
    for (const status of ['Converted', 'Rejected', 'Revised', 'Expired'] as const) expect(noPriceWarning({ ...draft, status, lines: [line(0)] })).toBeNull()
  })

  it('shows on the page and in the Send box, and blocks nothing there', async () => {
    api.getQuotation.mockResolvedValue(quotation({ customerId: 8, canShare: true, lines: [line(0), line(0)] }))
    api.getQuotationShare.mockResolvedValue({ link: '', mobile: '9847012345', email: null, whatsAppText: 'Hello', emailSubject: '', emailBody: '' })
    const { user } = open('/quotations/3')
    expect(await screen.findByText('2 lines have no price')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Send on WhatsApp' }))
    const send = await screen.findByRole('dialog', { name: 'Send on WhatsApp' })
    expect(await within(send).findByText('2 lines have no price')).toBeInTheDocument()
    expect(within(send).getByRole('button', { name: 'Open WhatsApp' })).toBeEnabled()
  })

  it.each([['Approved', 'Convert to order'], ['Expired', 'Customer said yes']] as const)('%s: no order until Give these free is ticked (task J.1)', async (status, button) => {
    api.getQuotation.mockResolvedValue(quotation({
      customerId: 8, status, canRecordAnswer: true, lines: [{ ...line(0), description: 'Ring tray' }, line(100)], charges: [{ ...line(0), description: 'Transport' }],
    }))
    orders.convertToOrder.mockRejectedValueOnce(new ApiError(400, { errors: { giveFree: ['No price on: Ring tray.'] } }))
      .mockResolvedValue({ id: 12, number: 'SO/0012', promisedDate: '', installationRequired: false })
    const { user, at } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: button }))
    const ask = within(await screen.findByRole('dialog', { name: button }))
    const tick = ask.getByRole('checkbox', { name: /Give these free\? Ring tray/ })
    expect(tick).toBeRequired()
    expect(tick).not.toHaveAccessibleName(/Tray$|Transport/)
    expect(ask.queryByText(/has no price/)).toBeNull()
    await user.click(ask.getByRole('button', { name: 'Make order' }))
    expect(ask.getByRole('alert')).toHaveTextContent('Tick Give these free')
    expect(orders.convertToOrder).not.toHaveBeenCalled()
    await user.click(tick)
    expect(ask.queryByRole('alert')).toBeNull()
    await user.click(ask.getByRole('button', { name: 'Make order' }))
    expect(await ask.findByRole('alert')).toHaveTextContent('No price on: Ring tray.')
    await user.click(ask.getByRole('button', { name: 'Make order' }))
    await waitFor(() => expect(at()).toBe('/orders/12'))
    expect(orders.convertToOrder).toHaveBeenLastCalledWith(3, expect.objectContaining({ giveFree: true }))
  })

  it('asks nothing when every item has a price, also at 100% discount', async () => {
    api.getQuotation.mockResolvedValue(quotation({ customerId: 8, lines: [{ ...line(100), discountPercent: 100, taxable: 0 }], charges: [line(0)] }))
    const { user } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Convert to order' }))
    expect(within(await box()).queryByRole('checkbox', { name: /free/ })).toBeNull()
  })
})

describe('Customer said yes (task G.3)', () => {
  const draft = { status: 'Draft', customerId: 8, canSend: true, canShare: true, canEdit: true, canRevise: false } as Partial<Quotation>
  const made = (more = {}) => ({ id: 12, number: 'SO/0012', promisedDate: '', installationRequired: false, ...more })

  it('one box from a Draft: the date by tap, We fit it ticked from the installation charge, then the order', async () => {
    api.getQuotation.mockResolvedValue(quotation({ ...draft, charges: [{ ...line(500), description: 'Installation' }] }))
    orders.convertToOrder.mockRejectedValueOnce(new ApiError(422, { detail: 'Valid till has passed.' }))
      .mockImplementation(async (_: number, input: { promisedDate: string }) => made({ promisedDate: input.promisedDate, installationRequired: true }))
    const { user, at } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Customer said yes' }))
    const ask = within(await yesBox())
    expect(ask.getByText(/also recorded as sent/)).toBeInTheDocument()
    for (const text of ['QT/0003 · v2', 'Sri Lakshmi', '₹118.00']) expect(ask.getByText(text)).toBeInTheDocument()
    expect(ask.getByRole('checkbox', { name: /We fit it/ })).toBeChecked()
    const before = (ask.getByLabelText(/Promised delivery date/) as HTMLInputElement).value
    await user.click(ask.getByRole('button', { name: '45 days' }))
    const date = (ask.getByLabelText(/Promised delivery date/) as HTMLInputElement).value
    expect(date > before).toBe(true)
    await user.click(ask.getByRole('button', { name: 'Make order' }))
    expect(await ask.findByText('Valid till has passed.')).toBeInTheDocument()
    await user.click(ask.getByRole('button', { name: 'Make order' }))
    await waitFor(() => expect(at()).toBe('/orders/12'))
    expect(orders.convertToOrder).toHaveBeenLastCalledWith(3, { promisedDate: date, installationRequired: true, notes: null, version: 5, giveFree: false })
    expect(screen.getByText('Order SO/0012 made')).toBeInTheDocument()
    expect(api.actOnQuotation).not.toHaveBeenCalled()
  })

  it('says so when another person made the order first', async () => {
    api.getQuotation.mockResolvedValue(quotation({ customerId: 8, status: 'Sent', canRecordAnswer: true }))
    orders.convertToOrder.mockResolvedValue(made({ promisedDate: '2026-01-01' }))
    const { user } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Customer said yes' }))
    expect(within(await yesBox()).getByRole('checkbox', { name: /We fit it/ })).not.toBeChecked()
    await user.click(within(await yesBox()).getByRole('button', { name: 'Make order' }))
    expect(await screen.findByText('Order SO/0012 was already made')).toBeInTheDocument()
  })

  it('on a lead: customer details first, then back to this box', async () => {
    api.getQuotation.mockResolvedValue(quotation({ status: 'Sent', canRecordAnswer: true }))
    crm.convertLead.mockImplementation(async () => {
      lead.status = 'Won'
      api.getQuotation.mockResolvedValue(quotation({ status: 'Sent', canRecordAnswer: true, customerId: 8, version: 6 }))
      return { customerId: 8, code: 'CU/0008' }
    })
    const { user, at } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Customer said yes' }))
    await user.click(within(await yesBox()).getByRole('button', { name: 'Add customer details' }))
    await user.type(await screen.findByRole('textbox', { name: /Address line 1/ }), '12 Raja Street')
    await user.click(screen.getByRole('button', { name: 'Convert to customer' }))
    expect(within(await yesBox()).getByRole('button', { name: 'Make order' })).toBeEnabled()
    expect(at()).toBe('/quotations/3')
  })

  it('above the limit the button is Ask the Owner, and yes is not offered', async () => {
    api.getQuotation.mockResolvedValue(quotation({ ...draft, needsApproval: true, canShare: false }))
    api.actOnQuotation.mockResolvedValue(quotation({ status: 'PendingApproval' }))
    const { user } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Ask the Owner' }))
    expect(api.actOnQuotation).toHaveBeenCalledWith(3, 'send', 5)
    expect(screen.queryByRole('button', { name: 'Customer said yes' })).toBeNull()
  })
})

describe('Customer approved, for a person who may not make orders', () => {
  beforeEach(() => {
    rights.order = false
  })

  it('asks first, and a failure stays in the box', async () => {
    api.getQuotation.mockResolvedValue(quotation({ status: 'Sent', canRecordAnswer: true }))
    api.actOnQuotation.mockRejectedValueOnce(new ApiError(422, { detail: 'This quotation has expired.' })).mockResolvedValue(quotation())
    const { user } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Customer approved' }))
    const ask = await screen.findByRole('dialog', { name: 'Did the customer approve?' })
    expect(api.actOnQuotation).not.toHaveBeenCalled()
    for (const text of ['QT/0003 · v2', 'Sri Lakshmi', '₹118.00']) expect(within(ask).getByText(text)).toBeInTheDocument()
    await user.click(within(ask).getByRole('button', { name: 'Yes, customer approved' }))
    expect(await within(ask).findByText('This quotation has expired.')).toBeInTheDocument()
    await user.click(within(ask).getByRole('button', { name: 'Yes, customer approved' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.actOnQuotation).toHaveBeenLastCalledWith(3, 'customer-approved', 5)
  })

  it('says that an expired quotation keeps the old price', async () => {
    api.getQuotation.mockResolvedValue(quotation({ status: 'Expired', canRecordAnswer: true }))
    const { user } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Customer approved' }))
    expect(within(await screen.findByRole('dialog')).getByText('This quotation expired on 10-Jan-2027. Yes keeps the old price.')).toBeInTheDocument()
  })
})

describe('waiting for the Owner', () => {
  it('writes the Owner a WhatsApp message with the discount, the total and the link', async () => {
    api.getQuotation.mockResolvedValue(quotation({ status: 'PendingApproval', totals: { ...quotation().totals, highestDiscountPercent: 12 } }))
    open('/quotations/3')
    const link = await screen.findByRole('link', { name: 'Tell the Owner on WhatsApp' })
    const url = new URL(link.getAttribute('href')!)
    expect(url.origin + url.pathname).toBe('https://wa.me/')
    expect(url.searchParams.get('text')).toBe(`Please approve a discount of 12% on quotation QT/0003 · v2 for Sri Lakshmi, total ₹118.00. ${window.location.origin}/quotations/3`)
  })

  it('does not offer it to the Owner', async () => {
    api.getQuotation.mockResolvedValue(quotation({ status: 'PendingApproval', canApprove: true }))
    open('/quotations/3')
    await screen.findByRole('button', { name: 'Approve discount' })
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull()
  })
})

describe('a quotation from a 3D design', () => {
  it('names the lines whose typed values could not be kept, until the next change', async () => {
    api.getQuotation.mockResolvedValue(quotation({ status: 'Draft', canSend: true, shopDesign: { ...linked, changed: true, canUpdate: true } }))
    api.actOnQuotation.mockResolvedValueOnce({ ...quotation({ status: 'Draft', canSend: true }), notCarried: ['Base: Oval (₹999.00, discount 0%, GST 18%)'] })
      .mockResolvedValue(quotation({ status: 'Sent' }))
    const { user } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Update quotation' }))
    expect(await screen.findByText('Base: Oval (₹999.00, discount 0%, GST 18%)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mark as sent' }))
    await waitFor(() => expect(screen.queryByText(/Base: Oval/)).toBeNull())
  })

  it('hides the old design list, unless it holds something', async () => {
    api.getQuotation.mockResolvedValue(quotation({ shopDesign: linked }))
    const first = open('/quotations/3')
    expect(await screen.findByText(/3D design SD\/0001 Rev B was approved with this quotation/)).toBeInTheDocument()
    expect(screen.queryByText('Design revisions')).toBeNull()
    first.unmount()
    manual.items = [{ id: 1, revision: 'A', status: 'InDesign' }]
    open('/quotations/3')
    expect(await screen.findByText('Design revisions')).toBeInTheDocument()
  })

  it('says it plainly when only the theme changed', async () => {
    api.getQuotation.mockResolvedValue(quotation({ customerId: 8, shopDesign: { ...linked, changed: true } }))
    const { user } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Convert to order' }))
    expect(within(await box()).getByText(/The order uses the quotation as it was made/)).toBeInTheDocument()
    expect(screen.queryByText(/not Rev B/)).toBeNull()
  })

  it('links the design only for who may open it, and warns in the order box when it changed', async () => {
    rights.designs = false
    api.getQuotation.mockResolvedValue(quotation({ customerId: 8, shopDesign: { ...linked, newestRevision: 'C', changed: true } }))
    const { user } = open('/quotations/3')
    await user.click(await screen.findByRole('button', { name: 'Convert to order' }))
    expect(within(await box()).getByText(/The order uses Rev B, not Rev C/)).toBeInTheDocument()
    expect(document.querySelector('a[href="/site-designs/9"]')).toBeNull()
    expect(screen.getByText('SD/0001 · Rev B')).toBeInTheDocument()
  })
})
