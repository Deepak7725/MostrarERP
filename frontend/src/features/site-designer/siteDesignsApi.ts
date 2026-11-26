import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { BadgeVariant } from '../../shared/ui'
import type { Option } from '../crm/leadsApi'
import type { Paged } from '../settings/settingsApi'

// API types for shop designs (task D.2). Same shapes as Application/Design/ShopDesignContracts.cs.

export type ShopDesignStatus = 'Draft' | 'Superseded'

export const OPENING_TYPES = ['Door', 'Entrance', 'Window', 'Pillar', 'Gap', 'Other'] as const
export type OpeningType = (typeof OPENING_TYPES)[number]

export interface ShopDesignListItem {
  id: number
  number: string
  revision: string
  floorName: string
  partyName: string
  isLead: boolean
  assignedTo: string | null
  wallCount: number
  updatedAtUtc: string
  status: ShopDesignStatus
}

export interface ShopOpening {
  id: number
  type: OpeningType
  name: string | null
  fromLeftMm: number
  widthMm: number
  fromFloorMm: number
  heightMm: number | null
}

export interface ShopWall {
  id: number
  name: string
  lengthMm: number
  heightMm: number
  cornerDegrees: number
  openings: ShopOpening[]
}

export interface ShopDesign {
  id: number
  number: string
  revision: string
  customerId: number | null
  leadId: number | null
  partyName: string
  partyCode: string | null
  showroomId: number | null
  showroom: string | null
  floorName: string
  assignedToId: number
  assignedTo: string | null
  notes: string | null
  status: ShopDesignStatus
  walls: ShopWall[]
  revisions: { id: number; revision: string; status: ShopDesignStatus; updatedAtUtc: string }[]
  createdAtUtc: string
  createdBy: string | null
  updatedAtUtc: string
  canEdit: boolean
  canDelete: boolean
  canRevise: boolean
  version: number
}

export interface ShopOpeningInput {
  id: number | null
  type: OpeningType
  name: string | null
  fromLeftMm: number
  widthMm: number
  fromFloorMm: number
  heightMm: number | null
}

export interface ShopWallInput {
  id: number | null
  name: string
  lengthMm: number
  heightMm: number
  cornerDegrees: number
  openings: ShopOpeningInput[]
}

export interface ShopDesignInput {
  customerId: number | null
  leadId: number | null
  showroomId: number | null
  floorName: string
  assignedToId: number | null
  notes: string | null
  walls: ShopWallInput[]
  version: number | null
}

export interface ShopDesignOptions {
  people: Option[]
  statuses: { key: ShopDesignStatus; name: string; isOpen: boolean }[]
  canAssign: boolean
}

export interface ShopDesignListQuery {
  sort: string
  search: string
  /** A status key, "current" (all but Superseded) or "all". */
  status: string
  assignedToId: string
  customerId?: string
  leadId?: string
}

export const SITE_DESIGNS_KEY = ['site-designs'] as const
export const SITE_DESIGN_OPTIONS_KEY = ['site-designs', 'options'] as const
export const siteDesignKey = (id: number) => ['site-designs', 'one', id] as const

export const getSiteDesigns = (q: ShopDesignListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<ShopDesignListItem>>(`/api/site-designs?${queryString({ ...q })}`, { signal })
export const exportSiteDesigns = (q: ShopDesignListQuery, columns: string[]) =>
  downloadFile(`/api/site-designs/export?${queryString({ ...q, columns: columns.join(',') })}`)
export const getSiteDesignOptions = (signal?: AbortSignal) => apiFetch<ShopDesignOptions>('/api/site-designs/options', { signal })
export const getSiteDesign = (id: number, signal?: AbortSignal) => apiFetch<ShopDesign>(`/api/site-designs/${id}`, { signal })
export const createSiteDesign = (input: ShopDesignInput) => apiFetch<ShopDesign>('/api/site-designs', { body: input })
export const updateSiteDesign = (id: number, input: ShopDesignInput) => apiFetch<ShopDesign>(`/api/site-designs/${id}`, { method: 'PUT', body: input })
export const newSiteDesignRevision = (id: number, version: number) => apiFetch<ShopDesign>(`/api/site-designs/${id}/new-revision`, { body: { version } })
export const deleteSiteDesign = (id: number) => apiFetch<void>(`/api/site-designs/${id}`, { method: 'DELETE' })

export const STATUS_BADGE: Record<ShopDesignStatus, BadgeVariant> = { Draft: 'neutral', Superseded: 'neutral' }

/** The name Settings → Workflow gives a status (the key while the options load). */
export const statusName = (options: ShopDesignOptions | undefined, key: string) => options?.statuses.find((s) => s.key === key)?.name ?? key

/** "SD/0001 · Rev A" */
export const designNo = (d: { number: string; revision: string }) => `${d.number} · Rev ${d.revision}`
