import { z } from 'zod'
import type { GoodsReceipt, GoodsReceiptInput, GoodsReceiptLineInput, GoodsReceiptOrder } from './purchaseApi'

// Same rules as the API's validator (Application/Purchase/GoodsReceiptContracts.cs). The server checks again, including the open balance.

const qty = /^\d{1,8}(\.\d{1,3})?$/
const money = /^\d{1,8}(\.\d{1,2})?$/

const lineSchema = z
  .object({
    materialId: z.string().min(1, 'Choose the material.'),
    purchaseOrderLineId: z.string(),
    /** Shown only: what is still open on the order (blank on a direct receipt). */
    open: z.string(),
    receivedQuantity: z.string().trim().refine((v) => qty.test(v) && Number(v) > 0, 'Enter the quantity received, like 10 or 2.5.'),
    acceptedQuantity: z.string().trim().refine((v) => qty.test(v), 'Enter the quantity accepted (0 or more).'),
    rate: z.string().trim().refine((v) => money.test(v), 'Enter the rate, like 1250 or 12.50.'),
    note: z.string().max(200, 'Use at most 200 characters.'),
  })
  .refine((l) => !qty.test(l.receivedQuantity) || !qty.test(l.acceptedQuantity) || Number(l.acceptedQuantity) <= Number(l.receivedQuantity), {
    path: ['acceptedQuantity'],
    message: 'Accepted cannot be more than received.',
  })

export const goodsReceiptSchema = z.object({
  purchaseOrderId: z.string(),
  supplierId: z.string().min(1, 'Choose the supplier.'),
  grnDate: z.string().min(1, 'Choose the date.'),
  supplierInvoiceNo: z.string().max(60, 'Use at most 60 characters.'),
  supplierInvoiceDate: z.string(),
  notes: z.string().max(2000, 'Use at most 2,000 characters.'),
  lines: z.array(lineSchema).min(1, 'Add at least one line.').max(200, 'A goods receipt has at most 200 lines.'),
})

export type GoodsReceiptValues = z.infer<typeof goodsReceiptSchema>
export type GrLineValues = GoodsReceiptValues['lines'][number]

export const newLine = (): GrLineValues => ({ materialId: '', purchaseOrderLineId: '', open: '', receivedQuantity: '', acceptedQuantity: '', rate: '', note: '' })

/** The open lines of a purchase order, each with everything still open as received and accepted. */
export const linesFromOrder = (order: GoodsReceiptOrder): GrLineValues[] =>
  order.lines.map((l) => ({
    materialId: String(l.materialId),
    purchaseOrderLineId: String(l.purchaseOrderLineId),
    open: String(l.balance),
    receivedQuantity: String(l.balance),
    acceptedQuantity: String(l.balance),
    rate: String(l.rate ?? ''),
    note: '',
  }))

export function toValues(grn: GoodsReceipt | null, today: string, poId: string): GoodsReceiptValues {
  return {
    purchaseOrderId: grn?.purchaseOrderId ? String(grn.purchaseOrderId) : poId,
    supplierId: grn ? String(grn.supplierId) : '',
    grnDate: grn?.grnDate ?? today,
    supplierInvoiceNo: grn?.supplierInvoiceNo ?? '',
    supplierInvoiceDate: grn?.supplierInvoiceDate ?? '',
    notes: grn?.notes ?? '',
    lines: grn
      ? grn.lines.map((l) => ({
          materialId: String(l.materialId),
          purchaseOrderLineId: l.purchaseOrderLineId ? String(l.purchaseOrderLineId) : '',
          // What was open before this receipt: ordered − accepted by other posted receipts.
          open: l.ordered != null ? String(Math.max(0, l.ordered - (l.acceptedBefore ?? 0))) : '',
          receivedQuantity: String(l.receivedQuantity),
          acceptedQuantity: String(l.acceptedQuantity),
          rate: String(l.rate ?? ''),
          note: l.note ?? '',
        }))
      : [],
  }
}

const lineInput = (l: GrLineValues): GoodsReceiptLineInput => ({
  materialId: Number(l.materialId),
  purchaseOrderLineId: l.purchaseOrderLineId === '' ? null : Number(l.purchaseOrderLineId),
  receivedQuantity: Number(l.receivedQuantity),
  acceptedQuantity: Number(l.acceptedQuantity),
  rate: Number(l.rate),
  note: l.note.trim() === '' ? null : l.note.trim(),
})

export function toInput(v: GoodsReceiptValues, version: number | null): GoodsReceiptInput {
  return {
    grnDate: v.grnDate,
    supplierId: Number(v.supplierId),
    purchaseOrderId: v.purchaseOrderId === '' ? null : Number(v.purchaseOrderId),
    supplierInvoiceNo: v.supplierInvoiceNo.trim() === '' ? null : v.supplierInvoiceNo.trim(),
    supplierInvoiceDate: v.supplierInvoiceDate === '' ? null : v.supplierInvoiceDate,
    notes: v.notes.trim() === '' ? null : v.notes.trim(),
    lines: v.lines.map(lineInput),
    version,
  }
}

/** Accepted quantity left after rejects, for the row's "Rejected" figure. */
export const rejected = (l: Pick<GrLineValues, 'receivedQuantity' | 'acceptedQuantity'>): number | null =>
  qty.test(l.receivedQuantity) && qty.test(l.acceptedQuantity) ? Math.round((Number(l.receivedQuantity) - Number(l.acceptedQuantity)) * 1000) / 1000 : null
