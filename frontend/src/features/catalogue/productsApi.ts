import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { Paged } from '../settings/settingsApi'

// API types for the Catalogue (task 1.6). Same shapes as Application/Catalogue/ProductContracts.cs.

export interface ProductListItem {
  id: number
  code: string
  name: string
  category: string
  model: string | null
  unit: string
  hsnCode: string
  gst: string
  mainPhotoId: number | null
  priceFrom: number | null
  priceTo: number | null
  variantCount: number
  isActive: boolean
}

export interface Variant {
  id: number
  label: string
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  salePrice: number
  /** Missing (not null) when the person may not see cost. Null = not entered. */
  costPrice?: number | null
  isActive: boolean
}

export interface Product {
  id: number
  code: string
  name: string
  categoryId: number
  category: string
  modelId: number | null
  model: string | null
  unitId: number
  unit: string
  hsnCodeId: number
  hsnCode: string
  taxRateId: number
  gst: string
  description: string | null
  finishIds: number[]
  colourIds: number[]
  mainPhotoId: number | null
  isActive: boolean
  canEdit: boolean
  version: number
  variants: Variant[]
}

export interface VariantInput {
  id: number | null
  label: string
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  salePrice: number
  costPrice: number | null
  isActive: boolean
}

export interface ProductInput {
  code: string
  name: string
  categoryId: number
  modelId: number | null
  unitId: number
  hsnCodeId: number
  taxRateId: number
  description: string | null
  finishIds: number[]
  colourIds: number[]
  isActive: boolean
  variants: VariantInput[]
  version: number | null
}

export interface ListOption {
  id: number
  name: string
  isActive: boolean
}

export interface HsnOption {
  id: number
  code: string
  description: string
  defaultTaxRateId: number | null
  isActive: boolean
}

export interface ProductOptions {
  categories: ListOption[]
  models: ListOption[]
  units: ListOption[]
  finishes: ListOption[]
  colours: ListOption[]
  hsnCodes: HsnOption[]
  taxRates: ListOption[]
  canSeeCost: boolean
}

export interface ProductListQuery {
  sort: string
  search: string
  categoryId: string
  modelId: string
  showInactive: boolean
}

export interface PriceChange {
  productId: number
  code: string
  name: string
  variantId: number
  label: string
  oldPrice: number
  newPrice: number
}

export interface PriceUpdatePreview {
  rows: PriceChange[]
  total: number
  products: number
}

export const PRODUCTS_KEY = ['products'] as const
export const PRODUCT_OPTIONS_KEY = ['products', 'options'] as const
export const productKey = (id: number) => ['products', 'one', id] as const

export const getProducts = (q: ProductListQuery & { page: number; pageSize: number }, signal?: AbortSignal) =>
  apiFetch<Paged<ProductListItem>>(`/api/products?${queryString({ ...q })}`, { signal })

/** Excel file of the list as filtered on screen (all columns; there is no cost in it). */
export const exportProducts = (q: ProductListQuery) => downloadFile(`/api/products/export?${queryString({ ...q })}`)

export const getProductOptions = (signal?: AbortSignal) => apiFetch<ProductOptions>('/api/products/options', { signal })
export const getProduct = (id: number, signal?: AbortSignal) => apiFetch<Product>(`/api/products/${id}`, { signal })
export const createProduct = (input: ProductInput) => apiFetch<Product>('/api/products', { body: input })
export const updateProduct = (id: number, input: ProductInput) => apiFetch<Product>(`/api/products/${id}`, { method: 'PUT', body: input })
export const setMainPhoto = (id: number, attachmentId: number) =>
  apiFetch<Product>(`/api/products/${id}/main-photo`, { method: 'PUT', body: { attachmentId } })

export const previewPriceUpdate = (categoryId: number | null, percent: number) =>
  apiFetch<PriceUpdatePreview>('/api/products/price-update/preview', { body: { categoryId, percent } })
export const applyPriceUpdate = (categoryId: number | null, percent: number, expectedCount: number) =>
  apiFetch<{ variants: number; products: number }>('/api/products/price-update', { body: { categoryId, percent, expectedCount } })
