import { apiFetch } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'

// API types for design revisions (task 1.10). Same shapes as Application/Sales/QuotationDesignContracts.cs.

export type DesignStatus = 'InDesign' | 'SentForApproval' | 'ChangesAsked' | 'Approved'

export interface QuotationDesign {
  id: number
  revision: string
  status: DesignStatus
  sentOn: string | null
  feedback: string | null
  approvedOn: string | null
  approvedBy: string | null
  photoId: number | null
  fileCount: number
  canDelete: boolean
  version: number
}

export interface QuotationDesignList {
  items: QuotationDesign[]
  contactNames: string[]
  /** Display names from Settings → Workflow, by status key. */
  statusNames: Record<DesignStatus, string>
  canEdit: boolean
}

export type DesignAction = 'send' | 'ask-changes' | 'approve' | 'unapprove'

export const designsKey = (quotationId: number) => ['quotations', 'designs', quotationId] as const

/** Status → badge colour (design §5.4). */
export const DESIGN_BADGE: Record<DesignStatus, BadgeVariant> = {
  InDesign: 'neutral',
  SentForApproval: 'accent',
  ChangesAsked: 'warn',
  Approved: 'ok',
}

const base = (quotationId: number) => `/api/quotations/${quotationId}/designs`

export const getDesigns = (quotationId: number, signal?: AbortSignal) => apiFetch<QuotationDesignList>(base(quotationId), { signal })
export const addDesign = (quotationId: number) => apiFetch<QuotationDesign>(base(quotationId), { body: {} })
export const saveDesign = (quotationId: number, d: QuotationDesign, input: { sentOn: string | null; feedback: string | null }) =>
  apiFetch<QuotationDesign>(`${base(quotationId)}/${d.id}`, { method: 'PUT', body: { ...input, version: d.version } })
export const actOnDesign = (
  quotationId: number,
  d: QuotationDesign,
  action: DesignAction,
  input: { feedback?: string | null; approvedBy?: string | null; approvedOn?: string | null } = {},
) => apiFetch<QuotationDesign>(`${base(quotationId)}/${d.id}/${action}`, { body: { ...input, version: d.version } })
export const deleteDesign = (quotationId: number, id: number) => apiFetch<void>(`${base(quotationId)}/${id}`, { method: 'DELETE' })

/** The approved revision, if any (shown as a badge at the top of the quotation). */
export const approvedDesign = (list: QuotationDesignList | undefined) => list?.items.find((d) => d.status === 'Approved')
