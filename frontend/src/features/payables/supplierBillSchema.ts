import { z } from 'zod'
import { previewLine, type BillFromReceipt, type SupplierBill, type SupplierBillInput, type SupplierBillLineInput } from './payablesApi'

// Same rules as the API's validator (Application/Purchase/PayablesContracts.cs). The server checks again, including GST rates and duplicates.

const qty = /^\d{1,7}(\.\d{1,3})?$/
const money = /^\d{1,8}(\.\d{1,2})?$/

const lineSchema = z.object({
  description: z.string().trim().min(1, 'Describe what was bought.').max(200, 'Use at most 200 characters.'),
  hsnCode: z.string().trim().max(8, 'Use at most 8 characters.'),
  quantity: z.string().trim().refine((v) => qty.test(v) && Number(v) > 0, 'Enter the quantity, like 10 or 2.5.'),
  rate: z.string().trim().refine((v) => money.test(v), 'Enter the rate, like 1250 or 12.50.'),
  gstPercent: z.string().min(1, 'Choose the GST rate.'),
})

export const supplierBillSchema = z.object({
  supplierId: z.string().min(1, 'Choose the supplier.'),
  billNo: z.string().trim().min(1, "Enter the supplier's bill number.").max(60, 'Use at most 60 characters.'),
  billDate: z.string().min(1, 'Choose the bill date.'),
  dueDate: z.string(),
  goodsReceiptId: z.string(),
  notes: z.string().max(2000, 'Use at most 2,000 characters.'),
  lines: z.array(lineSchema).min(1, 'Add at least one line.').max(200, 'A bill has at most 200 lines.'),
})

export type SupplierBillValues = z.infer<typeof supplierBillSchema>
export type BillLineValues = SupplierBillValues['lines'][number]

export const newLine = (): BillLineValues => ({ description: '', hsnCode: '', quantity: '', rate: '', gstPercent: '' })

/** Lines of a goods receipt; a GST % that is not an active rate is left blank so the person chooses it. */
export const linesFromReceipt = (start: BillFromReceipt, rates: number[]): BillLineValues[] =>
  start.lines.map((l) => ({
    description: l.description,
    hsnCode: l.hsnCode ?? '',
    quantity: String(l.quantity),
    rate: String(l.rate),
    gstPercent: rates.includes(l.gstPercent) ? String(l.gstPercent) : '',
  }))

export function toValues(bill: SupplierBill | null, today: string): SupplierBillValues {
  return {
    supplierId: bill ? String(bill.supplierId) : '',
    billNo: bill?.billNo ?? '',
    billDate: bill?.billDate ?? today,
    dueDate: bill?.dueDate ?? '',
    goodsReceiptId: bill?.goodsReceiptId ? String(bill.goodsReceiptId) : '',
    notes: bill?.notes ?? '',
    lines: bill ? bill.lines.map((l) => ({ description: l.description, hsnCode: l.hsnCode ?? '', quantity: String(l.quantity), rate: String(l.rate), gstPercent: String(l.gstPercent) })) : [],
  }
}

const lineInput = (l: BillLineValues): SupplierBillLineInput => ({
  description: l.description.trim(),
  hsnCode: l.hsnCode.trim() === '' ? null : l.hsnCode.trim(),
  quantity: Number(l.quantity),
  rate: Number(l.rate),
  gstPercent: Number(l.gstPercent),
})

export function toInput(v: SupplierBillValues, version: number | null): SupplierBillInput {
  return {
    supplierId: Number(v.supplierId),
    billNo: v.billNo.trim(),
    billDate: v.billDate,
    dueDate: v.dueDate === '' ? null : v.dueDate,
    goodsReceiptId: v.goodsReceiptId === '' ? null : Number(v.goodsReceiptId),
    notes: v.notes.trim() === '' ? null : v.notes.trim(),
    lines: v.lines.map(lineInput),
    version,
  }
}

/** Display-only amount of one line (taxable + GST), or null while the line is incomplete. */
export function lineAmount(l: Partial<Pick<BillLineValues, 'quantity' | 'rate' | 'gstPercent'>>): number | null {
  if (!qty.test(l.quantity ?? '') || !money.test(l.rate ?? '') || !l.gstPercent) return null
  return previewLine(Number(l.quantity), Number(l.rate), Number(l.gstPercent)).amount
}

/** Display-only sum of the complete lines. The server decides the real total (GST per line, rounding). */
export const billTotal = (lines: Partial<Pick<BillLineValues, 'quantity' | 'rate' | 'gstPercent'>>[]): number =>
  Math.round(lines.reduce((sum, l) => sum + (lineAmount(l) ?? 0), 0) * 100) / 100
