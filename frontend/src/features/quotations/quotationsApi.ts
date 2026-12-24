import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { HsnOption, ListOption } from '../catalogue/productsApi'
import type { Option } from '../crm/leadsApi'
import type { Paged } from '../settings/settingsApi'

// API types for Quotations (task 1.8). Same shapes as Application/Sales/QuotationContracts.cs.

export type QuotationStatus = 'Draft' | 'PendingApproval' | 'Sent' | 'Approved' | 'Converted' | 'Revised' | 'Expired' | 'Rejected'

export interface QuotationListItem {
  id: number
  number: string
  versionNumber: number
  quoteDate: string
  validTill: string
  partyName: string
  isLead: boolean
  assignedTo: string | null
  grandTotal: number
  status: QuotationStatus
}

export interface QuotationLine {
  isCharge: boolean
  productVariantId: number | null
  productId: number | null
  productCode: string | null
  variantLabel: string | null
  photoId: number | null
  description: string
  finishId: number | null
  finish: string | null
  colourId: number | null
  colour: string | null
  unitId: number | null
  unit: string | null
  hsnCode: string | null
  quantity: number
  rate: number
  discountPercent: number
  taxRateId: number
  gstPercent: number
  gross: number
  discount: number
  taxable: number
  cgst: number
  sgst: number
  igst: number
  amount: number
  /** Counted from the shop design (task D.7): Update quotation replaces these lines. */
  fromDesign: boolean
  /** A typed line's own size in mm (task E.11). */
  lengthMm?: number | null
  widthMm?: number | null
  heightMm?: number | null
}

export interface QuotationTotals {
  isInterState: boolean
  gross: number
  discount: number
  taxable: number
  cgst: number
  sgst: number
  igst: number
  roundOff: number
  grandTotal: number
  amountInWords: string
  highestDiscountPercent: number
}

export interface Quotation {
  id: number
  number: string
  versionNumber: number
  quoteDate: string
  validTill: string
  customerId: number | null
  leadId: number | null
  partyName: string
  partyCode: string | null
  contactName: string | null
  mobile: string | null
  gstin: string | null
  showroomId: number | null
  showroom: string | null
  placeOfSupply: string
  sellerStateCode: string
  assignedToId: number
  assignedTo: string | null
  terms: string | null
  notes: string | null
  status: QuotationStatus
  turnedDownReason: string | null
  rejectedReason: string | null
  approvedDiscountPercent: number | null
  discountApprovedBy: string | null
  lines: QuotationLine[]
  charges: QuotationLine[]
  totals: QuotationTotals
  versions: { id: number; versionNumber: number; status: QuotationStatus; quoteDate: string; grandTotal: number }[]
  createdAtUtc: string
  createdBy: string | null
  canEdit: boolean
  canDelete: boolean
  needsApproval: boolean
  canSend: boolean
  canApprove: boolean
  canRecordAnswer: boolean
  canRevise: boolean
  /** Send on WhatsApp / Email offered (task 1.9). */
  canShare: boolean
  /** The shop design revision it was counted from (task D.7). */
  shopDesign: QuotationDesignLink | null
  /** Only in the answer to Update from design: old lines whose typed values could not be kept (task F.47). */
  notCarried?: string[] | null
  /** The order made from it, when this person may see it (task G.3). */
  orderId: number | null
  version: number
}

/** The design a quotation was made from; `changed` = the newest revision now counts other lines. */
export interface QuotationDesignLink {
  id: number
  number: string
  revision: string
  newestId: number
  newestRevision: string
  changed: boolean
  canUpdate: boolean
}

/** What the Send box starts with (task 1.9): the customer's link and the Settings → Templates texts, filled in. */
export interface QuotationShare {
  link: string
  mobile: string | null
  email: string | null
  whatsAppText: string
  emailSubject: string
  emailBody: string
}

export interface QuotationLineInput {
  productVariantId: number | null
  description: string | null
  finishId: number | null
  colourId: number | null
  quantity: number
  unitId: number | null
  rate: number | null
  discountPercent: number
  taxRateId: number | null
  hsnCodeId: number | null
  fromDesign?: boolean
  lengthMm?: number | null
  widthMm?: number | null
  heightMm?: number | null
}

export interface QuotationChargeInput {
  name: string
  amount: number
  taxRateId: number | null
  hsnCodeId: number | null
}

export interface QuotationInput {
  customerId: number | null
  leadId: number | null
  showroomId: number | null
  validTill: string
  placeOfSupply: string
  assignedToId: number | null
  terms: string | null
  notes: string | null
  lines: QuotationLineInput[]
  charges: QuotationChargeInput[]
  version: number | null
  /** Task F.43: a new quotation only: the same key sent again finds the quotation it already made. */
  clientKey?: string
}

export interface QuotationPreview {
  lines: QuotationLine[]
  charges: QuotationLine[]
  totals: QuotationTotals
  needsApproval: boolean
}

export interface TaxRateOption {
  id: number
  name: string
  ratePercent: number
  isActive: boolean
}

export interface QuotationOptions {
  people: Option[]
  statuses: { key: QuotationStatus; name: string; isOpen: boolean }[]
  units: ListOption[]
  taxRates: TaxRateOption[]
  hsnCodes: HsnOption[]
  canAssign: boolean
  canApprove: boolean
  maxDiscountPercent: number | null
  validityDays: number
  defaultTerms: string | null
  sellerStateCode: string | null
  /** The Design library's extra charges (task D.1): a % is of the items' taxable value. */
  extraCharges: { id: number; name: string; defaultAmount: number | null; defaultPercent: number | null; taxRateId: number; hsnCodeId: number | null }[]
  /** Next step → who may do it (task G.3); see quotationNext.ts. */
  doers: Partial<Record<'edit' | 'approve' | 'order', string>>
}

export interface QuotationListQuery {
  sort: string
  search: string
  /** A status key, "current" (all but Revised) or "all". */
  status: string
  assignedToId: string
  customerId?: string
  leadId?: string
}

export type QuotationAction = 'send' | 'approve-discount' | 'turn-down' | 'customer-approved' | 'customer-rejected' | 'revise' | 'update-from-design'

export const QUOTATIONS_KEY = ['quotations'] as const
export const QUOTATION_OPTIONS_KEY = ['quotations', 'options'] as const
export const quotationKey = (id: number) => ['quotations', 'one', id] as const

export const getQuotations = (q: QuotationListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<QuotationListItem>>(`/api/quotations?${queryString({ ...q })}`, { signal })
export const exportQuotations = (q: QuotationListQuery, columns: string[]) =>
  downloadFile(`/api/quotations/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getQuotationOptions = (signal?: AbortSignal) => apiFetch<QuotationOptions>('/api/quotations/options', { signal })
export const getQuotation = (id: number, signal?: AbortSignal) => apiFetch<Quotation>(`/api/quotations/${id}`, { signal })
export const previewQuotation = (input: { placeOfSupply: string; lines: QuotationLineInput[]; charges: QuotationChargeInput[] }, signal?: AbortSignal) =>
  apiFetch<QuotationPreview>('/api/quotations/preview', { body: input, signal })
export const createQuotation = (input: QuotationInput) => apiFetch<Quotation>('/api/quotations', { body: input })
export const updateQuotation = (id: number, input: QuotationInput) => apiFetch<Quotation>(`/api/quotations/${id}`, { method: 'PUT', body: input })
export const deleteQuotation = (id: number) => apiFetch<void>(`/api/quotations/${id}`, { method: 'DELETE' })
export const actOnQuotation = (id: number, action: QuotationAction, version: number, reason: string | null = null) =>
  apiFetch<Quotation>(`/api/quotations/${id}/${action}`, { body: { reason, version } })

/** Make quotation (task D.7): a Draft counted from the shop design revision, or the one already made from it. */
export const makeQuotationFromDesign = (shopDesignId: number) => apiFetch<Quotation>(`/api/quotations/from-design/${shopDesignId}`, { method: 'POST' })

export const getQuotationShare = (id: number, signal?: AbortSignal) => apiFetch<QuotationShare>(`/api/quotations/${id}/share`, { signal })
export const downloadQuotationPdf = (id: number) => downloadFile(`/api/quotations/${id}/pdf`)

/**
 * wa.me link for a mobile number (10 digits = India, so 91 is added; a number with its country code is kept), or null
 * when the number is not usable.
 */
export function whatsAppLink(mobile: string, text: string): string | null {
  const digits = mobile.replace(/\D/g, '').replace(/^0+/, '')
  const number = digits.length === 10 ? `91${digits}` : digits
  if (number.length < 11 || number.length > 15) return null
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

/** mailto link that opens the person's own mail app; the address may be left blank. */
export const emailLink = (email: string, subject: string, body: string) =>
  `mailto:${email.trim()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`

export const looksLikeEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

/** Status → badge colour (design §5.4). */
export const STATUS_BADGE: Record<QuotationStatus, BadgeVariant> = {
  Draft: 'neutral',
  PendingApproval: 'warn',
  Sent: 'accent',
  Approved: 'ok',
  Converted: 'ok',
  Revised: 'neutral',
  Expired: 'bad',
  Rejected: 'bad',
}

/** The name Settings → Workflow gives a status (the key while the options load). */
export function statusName(options: QuotationOptions | undefined, key: string): string {
  return options?.statuses.find((s) => s.key === key)?.name ?? key
}

/** "QT/0001 · v2" */
export const docNo = (q: { number: string; versionNumber: number }) => `${q.number} · v${q.versionNumber}`

const PRICE_STILL_MATTERS: QuotationStatus[] = ['Draft', 'PendingApproval', 'Sent', 'Approved']

/** The warn Notice for item lines at rate 0, or null when there are none or the quotation is closed. It never blocks. */
export function noPriceWarning(q: Pick<Quotation, 'status' | 'lines' | 'canEdit' | 'canRevise'>): { title: string; children: string } | null {
  const lines = q.lines.filter((l) => l.rate === 0)
  if (lines.length === 0 || !PRICE_STILL_MATTERS.includes(q.status)) return null
  // A catalogue line takes its rate from Products when the quotation is saved; it cannot be typed in the editor.
  const start = lines.some((l) => l.productVariantId !== null) ? 'Set the price in Products, then use' : 'Use'
  return {
    title: lines.length === 1 ? '1 line has no price' : `${lines.length} lines have no price`,
    children: q.canEdit
      ? `${start} Edit to add it here.`
      : q.canRevise
        ? `${start} Revise to add it in a new version.`
        : q.status === 'PendingApproval'
          ? 'It can be added after the Owner has answered.'
          : 'Ask the salesperson to add it.',
  }
}

// Customer said yes or Convert to order on a lead's quotation: the customer form gets the quotation's id, and sends the person back with the box open.
export const convertLeadPath = (leadId: number, quotationId: number) => `/leads/${leadId}/convert?quotationId=${quotationId}`
export const CONVERT_PARAM = 'convert'
export const backToConvertPath = (quotationId: number) => `/quotations/${quotationId}?${CONVERT_PARAM}=1`

/** The quotation id in the customer form's address. Anyone can type an address, so only a positive whole number counts. */
export function returnQuotationId(params: URLSearchParams): number | null {
  const text = params.get('quotationId') ?? ''
  return /^[1-9]\d*$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : null
}
