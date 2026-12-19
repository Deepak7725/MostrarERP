import { z } from 'zod'
import type { HsnOption } from '../catalogue/productsApi'
import type { Quotation, QuotationChargeInput, QuotationInput, QuotationLineInput } from './quotationsApi'

// Same rules as the API's validators (Application/Sales/QuotationContracts.cs). The server checks again.

const quantity = z.string().trim().refine((v) => /^\d{1,7}(\.\d{1,3})?$/.test(v) && Number(v) > 0, 'Enter a quantity above 0.')
const discount = z.string().trim().refine((v) => v === '' || (/^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= 100), 'Enter 0 to 100.')
const money = /^\d{1,8}(\.\d{1,2})?$/

/** One editor row. Product rows show the catalogue's rate (read-only); typed rows carry their own. */
export const lineSchema = z
  .object({
    variantId: z.number().nullable(),
    productId: z.number().nullable(),
    /** "BUST-1 · H 30 cm" on product rows. */
    label: z.string(),
    photoId: z.number().nullable(),
    description: z.string().trim().max(500, 'Use at most 500 characters.'),
    finishId: z.string(),
    finish: z.string(),
    colourId: z.string(),
    colour: z.string(),
    quantity,
    unitId: z.string(),
    rate: z.string().trim(),
    discount,
    taxRateId: z.string(),
    hsnCodeId: z.string(),
    /** A typed line's own L × W × H (task E.11): whole mm as text, "" = blank. */
    lengthMm: z.string(),
    widthMm: z.string(),
    heightMm: z.string(),
    /** Counted from the shop design (task D.7); kept through edits so Update quotation knows which lines to replace. */
    fromDesign: z.boolean().optional(),
  })
  .superRefine((l, ctx) => {
    if (l.variantId !== null) return
    if (!l.description) ctx.addIssue({ code: 'custom', path: ['description'], message: 'Enter the description.' })
    if (!l.unitId) ctx.addIssue({ code: 'custom', path: ['unitId'], message: 'Choose the unit.' })
    if (!money.test(l.rate)) ctx.addIssue({ code: 'custom', path: ['rate'], message: 'Enter the rate.' })
    if (!l.taxRateId) ctx.addIssue({ code: 'custom', path: ['taxRateId'], message: 'Choose the GST rate.' })
    for (const key of ['lengthMm', 'widthMm', 'heightMm'] as const) {
      if (l[key] !== '' && !(Number(l[key]) >= 1 && Number(l[key]) <= 100_000)) ctx.addIssue({ code: 'custom', path: [key], message: 'Sizes are 1 to 100,000 mm.' })
    }
  })

export const chargeSchema = z.object({
  name: z.string().trim().min(1, 'Enter the name, like Transport.').max(500, 'Use at most 500 characters.'),
  amount: z.string().trim().refine((v) => money.test(v), 'Enter the amount.'),
  taxRateId: z.string().min(1, 'Choose the GST rate.'),
  hsnCodeId: z.string(),
})

export const quotationSchema = z.object({
  showroomId: z.string(),
  validTill: z.string().min(1, 'Pick the date.'),
  placeOfSupply: z.string().min(1, 'Choose the place of supply.'),
  assignedToId: z.string(),
  terms: z.string().max(4000, 'Use at most 4000 characters.'),
  notes: z.string().max(2000, 'Use at most 2000 characters.'),
  lines: z.array(lineSchema).min(1, 'Add at least one line.').max(200, 'A quotation has at most 200 lines.'),
  charges: z.array(chargeSchema).max(20, 'A quotation has at most 20 charges.'),
})

export type QuotationValues = z.infer<typeof quotationSchema>
export type LineValues = z.infer<typeof lineSchema>
export type ChargeValues = z.infer<typeof chargeSchema>

export const newTypedLine = (): LineValues => ({
  variantId: null, productId: null, label: '', photoId: null, description: '', finishId: '', finish: '', colourId: '', colour: '',
  quantity: '1', unitId: '', rate: '', discount: '', taxRateId: '', hsnCodeId: '', lengthMm: '', widthMm: '', heightMm: '',
})

export const newCharge = (): ChargeValues => ({ name: '', amount: '', taxRateId: '', hsnCodeId: '' })

const id = (v: number | null | undefined) => (v == null ? '' : String(v))
const num = (v: string) => (v.trim() === '' ? null : Number(v))

/** The editor's starting values: the quotation, or a new one with the Settings validity and terms and the first showroom. */
export function toValues(
  q: Quotation | null,
  start: { validTill: string; placeOfSupply: string; showroomId?: number | null; terms: string | null; assignedToId: number | null },
  hsnCodes: HsnOption[],
): QuotationValues {
  if (!q) {
    return {
      showroomId: id(start.showroomId), validTill: start.validTill, placeOfSupply: start.placeOfSupply, assignedToId: id(start.assignedToId),
      terms: start.terms ?? '', notes: '', lines: [], charges: [],
    }
  }
  return {
    showroomId: id(q.showroomId),
    validTill: q.validTill,
    placeOfSupply: q.placeOfSupply,
    assignedToId: id(q.assignedToId),
    terms: q.terms ?? '',
    notes: q.notes ?? '',
    lines: q.lines.map((l) => ({
      variantId: l.productVariantId,
      productId: l.productId,
      label: l.productCode ? `${l.productCode} · ${l.variantLabel ?? ''}` : '',
      photoId: l.photoId,
      description: l.description,
      finishId: id(l.finishId),
      finish: l.finish ?? '',
      colourId: id(l.colourId),
      colour: l.colour ?? '',
      quantity: String(l.quantity),
      unitId: id(l.unitId),
      rate: String(l.rate),
      discount: l.discountPercent ? String(l.discountPercent) : '',
      taxRateId: id(l.taxRateId),
      hsnCodeId: id(hsnCodes.find((h) => h.code === l.hsnCode)?.id),
      lengthMm: id(l.lengthMm),
      widthMm: id(l.widthMm),
      heightMm: id(l.heightMm),
      fromDesign: l.fromDesign,
    })),
    charges: q.charges.map((c) => ({ name: c.description, amount: String(c.rate), taxRateId: id(c.taxRateId), hsnCodeId: id(hsnCodes.find((h) => h.code === c.hsnCode)?.id) })),
  }
}

export function toLineInputs(lines: LineValues[]): QuotationLineInput[] {
  return lines.map((l) =>
    l.variantId !== null
      ? {
          productVariantId: l.variantId, description: l.description.trim() || null, finishId: num(l.finishId), colourId: num(l.colourId),
          quantity: Number(l.quantity), unitId: null, rate: null, discountPercent: Number(l.discount || 0), taxRateId: null, hsnCodeId: null,
          fromDesign: l.fromDesign ?? false,
        }
      : {
          productVariantId: null, description: l.description.trim(), finishId: num(l.finishId), colourId: num(l.colourId), quantity: Number(l.quantity),
          unitId: num(l.unitId), rate: num(l.rate), discountPercent: Number(l.discount || 0), taxRateId: num(l.taxRateId), hsnCodeId: num(l.hsnCodeId),
          lengthMm: num(l.lengthMm), widthMm: num(l.widthMm), heightMm: num(l.heightMm),
          fromDesign: l.fromDesign ?? false,
        },
  )
}

export const toChargeInputs = (charges: ChargeValues[]): QuotationChargeInput[] =>
  charges.map((c) => ({ name: c.name.trim(), amount: Number(c.amount), taxRateId: num(c.taxRateId), hsnCodeId: num(c.hsnCodeId) }))

export function toInput(v: QuotationValues, party: { customerId: number | null; leadId: number | null }, version: number | null): QuotationInput {
  return {
    ...party,
    showroomId: num(v.showroomId),
    validTill: v.validTill,
    placeOfSupply: v.placeOfSupply,
    assignedToId: num(v.assignedToId),
    terms: v.terms.trim() || null,
    notes: v.notes.trim() || null,
    lines: toLineInputs(v.lines),
    charges: toChargeInputs(v.charges),
    version,
  }
}

/** The live-totals request, or null while a row is still half typed (the last totals stay on screen). */
export function toPreview(v: { placeOfSupply?: string; lines?: unknown; charges?: unknown }) {
  const lines = z.array(lineSchema).safeParse(v.lines ?? [])
  const charges = z.array(chargeSchema).safeParse(v.charges ?? [])
  if (!v.placeOfSupply || !lines.success || !charges.success) return null
  return { placeOfSupply: v.placeOfSupply, lines: toLineInputs(lines.data), charges: toChargeInputs(charges.data) }
}

/** Maps the server's field names ("lines[0].quantity") onto the form's ("lines.0.quantity"). */
export const formField = (serverKey: string): string => serverKey.replace(/\[(\d+)\]/g, '.$1')

/** yyyy-MM-dd plus whole days (the API's DateOnly format). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
