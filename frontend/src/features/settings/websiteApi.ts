import { apiFetch, apiUrl } from '../../shared/api/http'

// Settings → Website, task 1.5 part (spec §2.12). Same shapes as Application/Website/WebsiteContracts.cs.

export interface WebsiteSettings {
  /** null = the first active Owner gets website leads. */
  leadsUserId: number | null
  /** null = no key made yet, so the website can't send enquiries. */
  enquiryKey: string | null
  people: Array<{ id: number; name: string }>
  version: number
}

export const WEBSITE_KEY = ['settings', 'website'] as const

export const getWebsite = (signal?: AbortSignal) => apiFetch<WebsiteSettings>('/api/settings/website', { signal })
export const saveWebsite = (input: { leadsUserId: number | null; version: number }) =>
  apiFetch<WebsiteSettings>('/api/settings/website', { method: 'PUT', body: input })
export const newEnquiryKey = () => apiFetch<WebsiteSettings>('/api/settings/website/enquiry-key', { method: 'POST' })

/** The address the website form posts to: the ERP's own address (in production one server serves the app and the API). */
export const enquiryAddress = (origin: string) => `${origin}/api/public/enquiries`

/** The address the website's form posts to: the API's own address with split hosting, else this page's. */
export const ourEnquiryAddress = () => enquiryAddress(new URL(apiUrl('/'), window.location.origin).origin)

/** The picker's value: "" = the first active Owner. */
export const personValue = (leadsUserId: number | null) => (leadsUserId ? String(leadsUserId) : '')
