import { z } from 'zod'
import type { Material, MaterialInput } from './materialsApi'

// Same rules as the API's validator (Application/Inventory/MaterialContracts.cs). The server checks again.

const qty = /^\d{1,8}(\.\d{1,3})?$/
const optionalQty = z.string().trim().refine((v) => v === '' || qty.test(v), 'Enter 0 or more, like 10 or 2.5.')

export const materialSchema = z
  .object({
    code: z.string().trim().min(1, 'Enter the material code.').max(30, 'Use at most 30 characters.'),
    name: z.string().trim().min(1, 'Enter the material name.').max(150, 'Use at most 150 characters.'),
    categoryId: z.string().min(1, 'Choose the category.'),
    unitId: z.string().min(1, 'Choose the unit.'),
    minimumStock: optionalQty,
    reorderQuantity: optionalQty,
    hsnCodeId: z.string(),
    taxRateId: z.string(),
    isActive: z.boolean(),
    openingQuantity: optionalQty,
    openingRate: z.string().trim(),
    openingDate: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.openingQuantity === '') return
    if (Number(v.openingQuantity) <= 0) ctx.addIssue({ code: 'custom', path: ['openingQuantity'], message: 'Enter a quantity above 0, or leave it empty.' })
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(v.openingRate)) ctx.addIssue({ code: 'custom', path: ['openingRate'], message: 'Enter the rate per unit, like 1250 or 12.50.' })
    if (!v.openingDate) ctx.addIssue({ code: 'custom', path: ['openingDate'], message: 'Enter the date of the opening stock.' })
  })

export type MaterialValues = z.infer<typeof materialSchema>

const text = (n: number | null | undefined) => (n == null ? '' : String(n))

export function toValues(m: Material | null, today: string): MaterialValues {
  return {
    code: m?.code ?? '',
    name: m?.name ?? '',
    categoryId: m ? String(m.categoryId) : '',
    unitId: m ? String(m.unitId) : '',
    minimumStock: text(m?.minimumStock),
    reorderQuantity: text(m?.reorderQuantity),
    hsnCodeId: text(m?.hsnCodeId),
    taxRateId: text(m?.taxRateId),
    isActive: m?.isActive ?? true,
    openingQuantity: text(m?.openingQuantity),
    openingRate: text(m?.openingRate),
    openingDate: m?.openingDate ?? today,
  }
}

const num = (v: string) => (v.trim() === '' ? null : Number(v))

export function toInput(v: MaterialValues, version: number | null): MaterialInput {
  const opening = v.openingQuantity.trim() !== ''
  return {
    code: v.code.trim(),
    name: v.name.trim(),
    categoryId: Number(v.categoryId),
    unitId: Number(v.unitId),
    minimumStock: num(v.minimumStock),
    reorderQuantity: num(v.reorderQuantity),
    hsnCodeId: num(v.hsnCodeId),
    taxRateId: num(v.taxRateId),
    isActive: v.isActive,
    openingQuantity: opening ? Number(v.openingQuantity) : null,
    openingRate: opening ? Number(v.openingRate) : null,
    openingDate: opening ? v.openingDate : null,
    version,
  }
}
