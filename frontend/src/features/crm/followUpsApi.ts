import { apiFetch, queryString } from '../../shared/api/http'
import type { TypedActivityKind } from '../../shared/ui'
import type { LeadStatus, Option, StatusOption } from './leadsApi'

// API types for My follow-ups (task 1.3). Same shapes as Application/Crm/FollowUpContracts.cs.

export interface LastActivity {
  kind: TypedActivityKind
  text: string
  atUtc: string
}

export interface FollowUpItem {
  id: number
  number: string
  businessName: string
  contactName: string
  mobile: string
  city: string | null
  assignedTo: string | null
  status: LeadStatus
  nextFollowUpDate: string
  version: number
  lastActivity: LastActivity | null
}

export interface FollowUps {
  /** Today in India (yyyy-MM-dd); earlier dates are overdue. */
  today: string
  items: FollowUpItem[]
  hasMore: boolean
}

export interface FollowUpOptions {
  people: Option[]
  canPickPerson: boolean
  statuses: StatusOption[]
  lostReasons: Option[]
  followUpRequired: boolean
}

export interface FollowUpDoneInput {
  kind: TypedActivityKind
  text: string
  /** Null = keep the status. */
  status: LeadStatus | null
  lostReasonId: number | null
  nextFollowUpDate: string | null
  version: number
}

export const FOLLOW_UPS_KEY = ['follow-ups'] as const
export const FOLLOW_UP_OPTIONS_KEY = ['follow-ups', 'options'] as const

export const getFollowUps = (assignedToId: string, signal?: AbortSignal) =>
  apiFetch<FollowUps>(`/api/follow-ups?${queryString({ assignedToId })}`, { signal })
export const getFollowUpOptions = (signal?: AbortSignal) => apiFetch<FollowUpOptions>('/api/follow-ups/options', { signal })
export const followUpDone = (leadId: number, input: FollowUpDoneInput) => apiFetch<void>(`/api/follow-ups/${leadId}/done`, { body: input })

export type FollowUpGroup = 'overdue' | 'today' | 'upcoming'

/** Overdue (before today), Today, Upcoming (the next 7 days), in date order within each group. */
export function groupFollowUps(items: FollowUpItem[], today: string): Record<FollowUpGroup, FollowUpItem[]> {
  const groups: Record<FollowUpGroup, FollowUpItem[]> = { overdue: [], today: [], upcoming: [] }
  for (const item of items) {
    const group = item.nextFollowUpDate < today ? 'overdue' : item.nextFollowUpDate === today ? 'today' : 'upcoming'
    groups[group].push(item)
  }
  return groups
}

/** Whole days from `from` to `to` (both yyyy-MM-dd). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
}

/** Links that open the phone's dialler and WhatsApp for an Indian 10-digit mobile number. */
export const callLink = (mobile: string) => `tel:+91${mobile}`
export const whatsAppLink = (mobile: string) => `https://wa.me/91${mobile}`
