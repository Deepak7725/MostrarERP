import { z } from 'zod'
import { isValidGstin } from '../../shared/lib/india'
import type { Supplier, SupplierInput } from './purchaseApi'

// Same rules as the API's validator (Application/Purchase/SupplierContracts.cs). The server checks again.

export const supplierSchema = z
  .object({
    name: z.string().trim().min(1, "Enter the supplier's name.").max(150, 'Use at most 150 characters.'),
    stateCode: z.string().min(1, 'Choose the state.'),
    gstin: z.string().trim(),
    contactPerson: z.string().trim().max(200, 'Use at most 200 characters.'),
    mobile: z.string().trim().refine((v) => v === '' || /^(\+?91)?[6-9]\d{9}$/.test(v.replace(/[\s-]/g, '')), 'Enter a 10-digit mobile number.'),
    email: z.string().trim().refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address.'),
    addressLine1: z.string().trim().max(200, 'Use at most 200 characters.'),
    addressLine2: z.string().trim().max(200, 'Use at most 200 characters.'),
    city: z.string().trim().max(100, 'Use at most 100 characters.'),
    pinCode: z.string().trim().refine((v) => v === '' || /^\d{6}$/.test(v), 'Enter a 6-digit PIN code.'),
    paymentTermsDays: z.string().trim().refine((v) => v === '' || (/^\d{1,3}$/.test(v) && Number(v) <= 365), 'Enter 0 to 365 days.'),
    materialsSupplied: z.string().trim().max(500, 'Use at most 500 characters.'),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.gstin === '') return
    const g = v.gstin.toUpperCase()
    if (!isValidGstin(g) || !g.startsWith(v.stateCode)) ctx.addIssue({ code: 'custom', path: ['gstin'], message: 'Enter a valid GSTIN whose first two digits match the state.' })
  })

export type SupplierValues = z.infer<typeof supplierSchema>

const text = (v: string | number | null | undefined) => (v == null ? '' : String(v))

export function toValues(s: Supplier | null): SupplierValues {
  return {
    name: s?.name ?? '',
    stateCode: s?.stateCode ?? '',
    gstin: text(s?.gstin),
    contactPerson: text(s?.contactPerson),
    mobile: text(s?.mobile),
    email: text(s?.email),
    addressLine1: text(s?.addressLine1),
    addressLine2: text(s?.addressLine2),
    city: text(s?.city),
    pinCode: text(s?.pinCode),
    paymentTermsDays: text(s?.paymentTermsDays),
    materialsSupplied: text(s?.materialsSupplied),
    isActive: s?.isActive ?? true,
  }
}

const orNull = (v: string) => (v.trim() === '' ? null : v.trim())

export function toInput(v: SupplierValues, version: number | null): SupplierInput {
  return {
    name: v.name.trim(),
    gstin: orNull(v.gstin)?.toUpperCase() ?? null,
    contactPerson: orNull(v.contactPerson),
    mobile: orNull(v.mobile),
    email: orNull(v.email),
    addressLine1: orNull(v.addressLine1),
    addressLine2: orNull(v.addressLine2),
    city: orNull(v.city),
    pinCode: orNull(v.pinCode),
    stateCode: v.stateCode,
    paymentTermsDays: v.paymentTermsDays.trim() === '' ? null : Number(v.paymentTermsDays),
    materialsSupplied: orNull(v.materialsSupplied),
    isActive: v.isActive,
    version,
  }
}
