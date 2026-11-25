import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { Paged } from '../settings/settingsApi'
import type { LeadStatus, Option } from './leadsApi'

// API types for Customers (task 1.4). Same shapes as Application/Crm/CustomerContracts.cs.

export interface CustomerListItem {
  id: number
  code: string
  businessName: string
  city: string
  gstin: string | null
  contactName: string | null
  contactMobile: string | null
  assignedTo: string | null
  isActive: boolean
}

export interface Contact {
  id: number
  name: string
  role: string | null
  mobile: string
  email: string | null
  isPrimary: boolean
  version: number
}

export interface Showroom {
  id: number
  name: string
  addressLine1: string
  addressLine2: string | null
  city: string
  pinCode: string | null
  stateCode: string
  contactName: string | null
  contactMobile: string | null
  version: number
}

export interface Customer {
  id: number
  code: string
  businessName: string
  gstin: string | null
  pan: string | null
  addressLine1: string
  addressLine2: string | null
  city: string
  pinCode: string | null
  stateCode: string
  assignedToId: number
  assignedTo: string | null
  paymentTermDays: number
  notes: string | null
  isActive: boolean
  createdAtUtc: string
  createdBy: string | null
  canEdit: boolean
  version: number
  contacts: Contact[]
  showrooms: Showroom[]
}

export interface CustomerInput {
  businessName: string
  gstin: string | null
  pan: string | null
  addressLine1: string
  addressLine2: string | null
  city: string
  pinCode: string | null
  stateCode: string
  assignedToId: number | null
  paymentTermDays: number
  notes: string | null
  isActive: boolean
  version: number | null
}

export interface ContactInput {
  name: string
  role: string | null
  mobile: string
  email: string | null
  isPrimary: boolean
  version: number | null
}

export interface ShowroomInput {
  name: string
  addressLine1: string
  addressLine2: string | null
  city: string
  pinCode: string | null
  stateCode: string
  contactName: string | null
  contactMobile: string | null
  version: number | null
}

export interface NewCustomerInput {
  customer: CustomerInput
  contact: ContactInput
  showroom: ShowroomInput | null
}

export interface ConvertLeadInput {
  existingCustomerId: number | null
  newCustomer: NewCustomerInput | null
  version: number
}

export interface CustomerMatch {
  id: number
  code: string
  businessName: string
  assignedTo: string | null
  matchedOn: string
  isActive: boolean
  canOpen: boolean
}

export interface CustomerOptions {
  people: Option[]
  canAssign: boolean
  defaultStateCode: string | null
}

export interface CustomerLead {
  id: number
  number: string
  createdAtUtc: string
  contactName: string
  status: LeadStatus
  statusName: string
  assignedTo: string | null
}

export interface CustomerListQuery {
  sort: string
  search: string
  assignedToId: string
  showInactive: boolean
}

export const CUSTOMERS_KEY = ['customers'] as const
export const CUSTOMER_OPTIONS_KEY = ['customers', 'options'] as const
export const customerKey = (id: number) => ['customers', 'one', id] as const

export const getCustomers = (q: CustomerListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<CustomerListItem>>(`/api/customers?${queryString({ ...q })}`, { signal })

/** Excel file of the list as filtered on screen; `columns` = the server's column keys in screen order. */
export const exportCustomers = (q: CustomerListQuery, columns: string[]) =>
  downloadFile(`/api/customers/export?${queryString({ ...q, columns: columns.join(',') })}`)

export const getCustomerOptions = (signal?: AbortSignal) => apiFetch<CustomerOptions>('/api/customers/options', { signal })
export const getCustomer = (id: number, signal?: AbortSignal) => apiFetch<Customer>(`/api/customers/${id}`, { signal })
export const getCustomerLeads = (id: number, signal?: AbortSignal) => apiFetch<CustomerLead[]>(`/api/customers/${id}/leads`, { signal })
export const findCustomerMatches = (mobile: string, gstin: string) =>
  apiFetch<CustomerMatch[]>(`/api/customers/matches?${queryString({ mobile, gstin })}`)

export const createCustomer = (input: NewCustomerInput) => apiFetch<Customer>('/api/customers', { body: input })
export const updateCustomer = (id: number, input: CustomerInput) => apiFetch<Customer>(`/api/customers/${id}`, { method: 'PUT', body: input })
export const convertLead = (leadId: number, input: ConvertLeadInput) =>
  apiFetch<{ customerId: number; code: string }>(`/api/leads/${leadId}/convert`, { body: input })

export const addContact = (id: number, input: ContactInput) => apiFetch<Customer>(`/api/customers/${id}/contacts`, { body: input })
export const updateContact = (id: number, contactId: number, input: ContactInput) =>
  apiFetch<Customer>(`/api/customers/${id}/contacts/${contactId}`, { method: 'PUT', body: input })
export const deleteContact = (id: number, contactId: number) =>
  apiFetch<Customer>(`/api/customers/${id}/contacts/${contactId}`, { method: 'DELETE' })

export const addShowroom = (id: number, input: ShowroomInput) => apiFetch<Customer>(`/api/customers/${id}/showrooms`, { body: input })
export const updateShowroom = (id: number, showroomId: number, input: ShowroomInput) =>
  apiFetch<Customer>(`/api/customers/${id}/showrooms/${showroomId}`, { method: 'PUT', body: input })
export const deleteShowroom = (id: number, showroomId: number) =>
  apiFetch<Customer>(`/api/customers/${id}/showrooms/${showroomId}`, { method: 'DELETE' })
