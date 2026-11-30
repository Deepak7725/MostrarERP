import { z } from 'zod'
import { formatINR } from '../../shared/lib/format'
import { formatSize, type LengthUnit } from '../../shared/length/lengthUnit'
import type { Product, ProductInput, VariantInput } from './productsApi'

// Same rules as the API's validators (Application/Catalogue/ProductContracts.cs). The server checks again.

/** Sizes are kept in whole mm; the form holds them as mm text and the boxes convert to the unit the person chose (30 Nov 2026). */
export const cmToMm = (cm: string): number | null => (cm.trim() === '' ? null : Math.round(Number(cm) * 10))

export const mmToCm = (mm: number | null): string => (mm === null ? '' : String(mm / 10))

const mmText = (mm: number | null): string => (mm === null ? '' : String(mm))
const toMm = (text: string): number | null => (text.trim() === '' ? null : Number(text))

const size = z.string().trim().refine((v) => v === '' || (/^\d{1,6}$/.test(v) && Number(v) > 0), 'Enter a size above 0, like 30 or 12.5.')
const price = z.string().trim().refine((v) => /^\d{1,8}(\.\d{1,2})?$/.test(v), 'Enter a price, like 1250 or 1250.50.')
const optionalPrice = z.string().trim().refine((v) => v === '' || /^\d{1,8}(\.\d{1,2})?$/.test(v), 'Enter a price, or leave it empty.')

export const variantSchema = z.object({
  variantId: z.number().nullable(),
  label: z.string().trim().min(1, 'Enter the size name, like Standard or H 30 cm.').max(60, 'Use at most 60 characters.'),
  length: size,
  width: size,
  height: size,
  salePrice: price,
  costPrice: optionalPrice,
  isActive: z.boolean(),
})

export const productSchema = z
  .object({
    code: z.string().trim().min(1, 'Enter the product code.').max(30, 'Use at most 30 characters.'),
    name: z.string().trim().min(1, 'Enter the product name.').max(150, 'Use at most 150 characters.'),
    categoryId: z.string().min(1, 'Choose the category.'),
    modelId: z.string(),
    unitId: z.string().min(1, 'Choose the unit.'),
    hsnCodeId: z.string().min(1, 'Choose the HSN code.'),
    taxRateId: z.string().min(1, 'Choose the GST rate.'),
    description: z.string().trim().max(2000, 'Use at most 2000 characters.'),
    finishIds: z.array(z.string()),
    colourIds: z.array(z.string()),
    isActive: z.boolean(),
    variants: z.array(variantSchema).min(1, 'Add at least one size.').max(50, 'A product can have up to 50 sizes.'),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>()
    v.variants.forEach((variant, i) => {
      const key = variant.label.trim().toLowerCase()
      if (key && seen.has(key)) ctx.addIssue({ code: 'custom', path: ['variants', i, 'label'], message: 'Two sizes have the same name.' })
      seen.add(key)
    })
    if (v.isActive && !v.variants.some((x) => x.isActive))
      ctx.addIssue({ code: 'custom', path: ['variants'], message: 'An active product needs at least one active size.' })
  })

export type ProductValues = z.infer<typeof productSchema>
export type VariantValues = z.infer<typeof variantSchema>

export const newVariant = (): VariantValues => ({ variantId: null, label: '', length: '', width: '', height: '', salePrice: '', costPrice: '', isActive: true })

export function toValues(p: Product | null): ProductValues {
  return {
    code: p?.code ?? '',
    name: p?.name ?? '',
    categoryId: p ? String(p.categoryId) : '',
    modelId: p?.modelId ? String(p.modelId) : '',
    unitId: p ? String(p.unitId) : '',
    hsnCodeId: p ? String(p.hsnCodeId) : '',
    taxRateId: p ? String(p.taxRateId) : '',
    description: p?.description ?? '',
    finishIds: p?.finishIds.map(String) ?? [],
    colourIds: p?.colourIds.map(String) ?? [],
    isActive: p?.isActive ?? true,
    variants: p
      ? p.variants.map((v) => ({
          variantId: v.id,
          label: v.label,
          length: mmText(v.lengthMm),
          width: mmText(v.widthMm),
          height: mmText(v.heightMm),
          salePrice: String(v.salePrice),
          costPrice: v.costPrice == null ? '' : String(v.costPrice),
          isActive: v.isActive,
        }))
      : [{ ...newVariant(), label: 'Standard' }],
  }
}

export function toInput(v: ProductValues, version: number | null): ProductInput {
  return {
    code: v.code.trim(),
    name: v.name.trim(),
    categoryId: Number(v.categoryId),
    modelId: v.modelId ? Number(v.modelId) : null,
    unitId: Number(v.unitId),
    hsnCodeId: Number(v.hsnCodeId),
    taxRateId: Number(v.taxRateId),
    description: v.description.trim() || null,
    finishIds: v.finishIds.map(Number),
    colourIds: v.colourIds.map(Number),
    isActive: v.isActive,
    variants: v.variants.map(
      (x): VariantInput => ({
        id: x.variantId,
        label: x.label.trim(),
        lengthMm: toMm(x.length),
        widthMm: toMm(x.width),
        heightMm: toMm(x.height),
        salePrice: Number(x.salePrice),
        costPrice: x.costPrice.trim() === '' ? null : Number(x.costPrice),
        isActive: x.isActive,
      }),
    ),
    version,
  }
}

/** Maps the server's field names ("variants[0].salePrice") onto the form's ("variants.0.salePrice"). */
export const formField = (serverKey: string): string => serverKey.replace(/\[(\d+)\]/g, '.$1')

/** "30 × 12 × 30 cm" from whole mm, in the chosen unit (cm unless told); blank sizes are skipped. */
export function sizeText(v: { lengthMm: number | null; widthMm: number | null; heightMm: number | null }, unit: LengthUnit = 'cm'): string {
  const parts = [v.lengthMm, v.widthMm, v.heightMm].filter((x): x is number => x !== null)
  return parts.length === 0 ? '' : formatSize(parts, unit)
}

/** The bulk price update's percentage: -90 to +100, not 0, at most two decimals. */
export const percentSchema = z
  .string()
  .trim()
  .refine((v) => /^[+-]?\d{1,3}(\.\d{1,2})?$/.test(v), 'Enter a percentage, like 5 or -10.')
  .refine((v) => Number(v) !== 0, 'Enter a percentage other than 0.')
  .refine((v) => Number(v) >= -90 && Number(v) <= 100, 'Enter a percentage from -90 to +100.')

/** The size after shrinking a photo so no side is over `max` pixels (never enlarges). */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** "₹1,000.00", "₹1,000.00 – ₹1,200.00" or nothing when no size is on. */
export function priceRange(from: number | null, to: number | null): string {
  if (from === null || to === null) return '—'
  return from === to ? formatINR(from) : `${formatINR(from)} – ${formatINR(to)}`
}
