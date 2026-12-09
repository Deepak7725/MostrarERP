import { apiFetch, apiUrl } from '../../shared/api/http'

// API types for Settings → Company and Branches (task 0.7). Same shapes as Application/Settings.

export interface Address {
  line1: string | null
  line2: string | null
  city: string | null
  pinCode: string | null
}

export interface ImageInfo {
  fileName: string
  sizeBytes: number
  contentType: string
  updatedAtUtc: string
}

export interface CompanyProfile {
  name: string
  legalName: string | null
  stateCode: string
  gstin: string | null
  pan: string | null
  address: Address
  phone: string | null
  email: string | null
  website: string | null
  logo: ImageInfo | null
  signature: ImageInfo | null
  version: number
}

export type CompanyProfileInput = Omit<CompanyProfile, 'logo' | 'signature'>

export interface BankAccount {
  id: number
  bankName: string
  accountNumber: string
  ifsc: string
  branchName: string | null
  upiId: string | null
  isPrintDefault: boolean
  version: number
}

export type BankAccountInput = Omit<BankAccount, 'id' | 'isPrintDefault' | 'version'> & { version: number | null }

export interface Branch {
  id: number
  name: string
  code: string
  address: Address
  stateCode: string | null
  gstin: string | null
  phone: string | null
  isActive: boolean
  version: number
}

export type BranchInput = Omit<Branch, 'id' | 'version'> & { version: number | null }

export interface Paged<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export type ImageKind = 'logo' | 'signature'

export const COMPANY_KEY = ['settings', 'company'] as const
export const BANKS_KEY = ['settings', 'bank-accounts'] as const
export const BRANCHES_KEY = ['settings', 'branches'] as const

export const getCompany = (signal?: AbortSignal) => apiFetch<CompanyProfile>('/api/settings/company', { signal })
export const saveCompany = (input: CompanyProfileInput) => apiFetch<CompanyProfile>('/api/settings/company', { method: 'PUT', body: input })

/** Adds the file's last-change time so the browser shows a replaced image at once. */
export const imageUrl = (kind: ImageKind, info: ImageInfo) => apiUrl(`/api/settings/company/images/${kind}?v=${encodeURIComponent(info.updatedAtUtc)}`)

export function uploadImage(kind: ImageKind, file: File) {
  const form = new FormData()
  form.append('file', file)
  return apiFetch<CompanyProfile>(`/api/settings/company/images/${kind}`, { method: 'PUT', body: form })
}

export const removeImage = (kind: ImageKind) => apiFetch<CompanyProfile>(`/api/settings/company/images/${kind}`, { method: 'DELETE' })

export const getBankAccounts = (signal?: AbortSignal) => apiFetch<BankAccount[]>('/api/settings/company/bank-accounts', { signal })
export const addBankAccount = (input: BankAccountInput) => apiFetch<BankAccount>('/api/settings/company/bank-accounts', { body: input })
export const updateBankAccount = (id: number, input: BankAccountInput) =>
  apiFetch<BankAccount>(`/api/settings/company/bank-accounts/${id}`, { method: 'PUT', body: input })
export const removeBankAccount = (id: number) => apiFetch<void>(`/api/settings/company/bank-accounts/${id}`, { method: 'DELETE' })
export const setPrintDefault = (id: number) => apiFetch<BankAccount[]>(`/api/settings/company/bank-accounts/${id}/print-default`, { method: 'POST' })

export function getBranches(params: { page: number; pageSize: number; search: string }, signal?: AbortSignal) {
  const query = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize), sort: 'name' })
  if (params.search.trim()) query.set('search', params.search.trim())
  return apiFetch<Paged<Branch>>(`/api/settings/branches?${query}`, { signal })
}

export const createBranch = (input: BranchInput) => apiFetch<Branch>('/api/settings/branches', { body: input })
export const updateBranch = (id: number, input: BranchInput) => apiFetch<Branch>(`/api/settings/branches/${id}`, { method: 'PUT', body: input })

/** Blank text boxes are sent as null ("not given"). */
export const blankToNull = (value: string | null | undefined): string | null => (value && value.trim() ? value.trim() : null)
