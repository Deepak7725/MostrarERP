import { z } from 'zod'
import { isValidGstin } from '../../shared/lib/india'

// Same rules as the API's validators (Application/Settings/CompanySettingsContracts.cs). The server checks again.
// Optional boxes may be left blank.

const optional = (pattern: RegExp, message: string) =>
  z.string().trim().refine((v) => v === '' || pattern.test(v), message)

export const PIN = optional(/^[1-9][0-9]{5}$/, 'Enter a 6-digit PIN code, like 641105.')
const phone = optional(/^\+?[0-9 ()-]{6,20}$/, 'Enter a phone number, like 0422 2345678 or 98470 12345.')
const gstin = z.string().trim().refine((v) => v === '' || isValidGstin(v.toUpperCase()), 'Enter a valid 15-character GSTIN, like 33ABCDE1234F1Z7.')

const address = {
  line1: z.string().trim().max(200, 'Use at most 200 characters.'),
  line2: z.string().trim().max(200, 'Use at most 200 characters.'),
  city: z.string().trim().max(100, 'Use at most 100 characters.'),
  pinCode: PIN,
}

export const companySchema = z
  .object({
    name: z.string().trim().min(1, 'Enter the company name.').max(200),
    legalName: z.string().trim().max(200),
    stateCode: z.string().min(1, 'Choose the state.'),
    gstin,
    pan: optional(/^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/, 'Enter a valid 10-character PAN, like ABCDE1234F.'),
    ...address,
    phone,
    email: optional(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'Enter a valid email address, like name@mostrarpack.com.'),
    website: optional(/^https?:\/\/\S+\.\S+$/, 'Enter the full address, like https://www.mostrarpack.com.'),
  })
  .superRefine((v, ctx) => {
    const g = v.gstin.toUpperCase()
    if (g && !g.startsWith(v.stateCode)) ctx.addIssue({ code: 'custom', path: ['gstin'], message: "The GSTIN's first two digits must match the state." })
    if (g.length === 15 && v.pan && g.slice(2, 12) !== v.pan.toUpperCase())
      ctx.addIssue({ code: 'custom', path: ['pan'], message: 'The PAN must match characters 3–12 of the GSTIN.' })
  })

export type CompanyValues = z.infer<typeof companySchema>

export const bankSchema = z.object({
  bankName: z.string().trim().min(1, 'Enter the bank name.').max(100),
  accountNumber: z.string().trim().regex(/^[0-9]{9,18}$/, 'An account number has 9 to 18 digits.'),
  ifsc: z.string().trim().regex(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, 'Enter a valid 11-character IFSC, like HDFC0001234.'),
  branchName: z.string().trim().max(100),
  upiId: optional(/^[A-Za-z0-9.\-_]{2,256}@[A-Za-z]{2,64}$/, 'Enter a UPI ID, like mostrarpack@hdfcbank.'),
})

export type BankValues = z.infer<typeof bankSchema>

export const branchSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter the branch name.').max(150),
    code: z.string().trim().regex(/^[A-Za-z0-9]{1,20}$/, 'Use letters and numbers only (up to 20), like HO or TCR.'),
    ...address,
    stateCode: z.string(),
    gstin,
    phone,
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.gstin && !v.stateCode) ctx.addIssue({ code: 'custom', path: ['stateCode'], message: "Choose the state of the branch's GSTIN." })
    else if (v.gstin && !v.gstin.toUpperCase().startsWith(v.stateCode))
      ctx.addIssue({ code: 'custom', path: ['gstin'], message: "The GSTIN's first two digits must match the branch's state." })
  })

export type BranchValues = z.infer<typeof branchSchema>
