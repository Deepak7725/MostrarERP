import { z } from 'zod'
import type { PoMaterialOption, PurchaseOrder, PurchaseOrderInput, PurchaseOrderLineInput } from './purchaseApi'

// Same rules as the API's validator (Application/Purchase/PurchaseOrderContracts.cs). The server checks again.

const qty = /^\d{1,8}(\.\d{1,3})?$/
const money = /^\d{1,8}(\.\d{1,2})?$/

const lineSchema = z.object({
  materialId: z.string().min(1, 'Choose the material.'),
  quantity: z.string().trim().refine((v) => qty.test(v) && Number(v) > 0, 'Enter a quantity above 0, like 10 or 2.5.'),
  rate: z.string().trim().refine((v) => money.test(v), 'Enter the rate, like 1250 or 12.50.'),
  taxRateId: z.string().min(1, 'Choose the GST rate.'),
})

export const purchaseOrderSchema = z.object({
  supplierId: z.string().min(1, 'Choose the supplier.'),
  expectedDate: z.string(),
  terms: z.string().max(4000, 'Use at most 4,000 characters.'),
  notes: z.string().max(2000, 'Use at most 2,000 characters.'),
  lines: z.array(lineSchema).min(1, 'Add at least one line.').max(200, 'A purchase order has at most 200 lines.'),
})

export type PurchaseOrderValues = z.infer<typeof purchaseOrderSchema>
export type PoLineValues = PurchaseOrderValues['lines'][number]

export const newLine = (): PoLineValues => ({ materialId: '', quantity: '', rate: '', taxRateId: '' })

/** "Order this" on a material (task G.6): its reorder quantity, usual GST rate and last purchase rate, all still changeable. */
export const lineOf = (m: PoMaterialOption, quantity: number | null): PoLineValues => ({
  materialId: String(m.id), quantity: quantity ? String(quantity) : '', rate: m.lastPurchaseRate == null ? '' : String(m.lastPurchaseRate), taxRateId: m.taxRateId ? String(m.taxRateId) : '',
})

export function toValues(po: PurchaseOrder | null, defaultTerms: string | null): PurchaseOrderValues {
  return {
    supplierId: po ? String(po.supplierId) : '',
    expectedDate: po?.expectedDate ?? '',
    terms: po ? (po.terms ?? '') : (defaultTerms ?? ''),
    notes: po?.notes ?? '',
    lines: po
      ? po.lines.map((l) => ({ materialId: String(l.materialId), quantity: String(l.quantity), rate: String(l.rate ?? ''), taxRateId: String(l.taxRateId) }))
      : [newLine()],
  }
}

const lineInput = (l: PoLineValues): PurchaseOrderLineInput => ({
  materialId: Number(l.materialId),
  quantity: Number(l.quantity),
  rate: Number(l.rate),
  taxRateId: l.taxRateId === '' ? null : Number(l.taxRateId),
})

export function toInput(v: PurchaseOrderValues, version: number | null): PurchaseOrderInput {
  return {
    supplierId: Number(v.supplierId),
    expectedDate: v.expectedDate === '' ? null : v.expectedDate,
    terms: v.terms.trim() === '' ? null : v.terms.trim(),
    notes: v.notes.trim() === '' ? null : v.notes.trim(),
    lines: v.lines.map(lineInput),
    version,
  }
}

/** The live-totals request, or null while a supplier or any line is still half typed. */
export function toPreview(v: Partial<{ supplierId: string; lines: Partial<PoLineValues>[] }>): { supplierId: number; lines: PurchaseOrderLineInput[] } | null {
  if (!v.supplierId || !v.lines || v.lines.length === 0) return null
  const complete = v.lines.every((l) => l.materialId && l.taxRateId && l.quantity && qty.test(l.quantity) && Number(l.quantity) > 0 && l.rate !== undefined && money.test(l.rate))
  return complete ? { supplierId: Number(v.supplierId), lines: (v.lines as PoLineValues[]).map(lineInput) } : null
}
