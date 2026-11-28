import { z } from 'zod'
import { isValidGstin, MOBILE_PATTERN } from '../../shared/lib/india'
import { strongPassword } from '../../shared/lib/rules'
import { checkFormat, MAX_NUMBER } from './numberingApi'
import { normalizeHsn, parseRate } from './taxListsApi'
import { parseHalfDays, unknownPlaceholders } from './workflowApi'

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

// Settings → Users and Roles (task 0.8). Same rules as Application/Settings/UsersRolesContracts.cs.

/** The user form. The temporary password is asked for only when adding a user (decided 18 Nov 2026). */
export const userSchema = (isNew: boolean) =>
  z.object({
    fullName: z.string().trim().min(1, 'Enter a name.').max(150, 'Use at most 150 characters.'),
    email: z.string().trim().min(1, 'Enter an email address.').max(200).regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'Enter a valid email address, like name@mostrarpack.com.'),
    mobile: z.string().trim().min(1, 'Enter the mobile number.').regex(MOBILE_PATTERN, 'Enter a 10-digit mobile number, like 98470 12345.'),
    roleIds: z.array(z.number()).min(1, 'Choose at least one role.'),
    defaultBranchId: z.string().min(1, 'Choose the default branch.'),
    allowedBranchIds: z.array(z.number()),
    isActive: z.boolean(),
    password: isNew ? strongPassword : z.string(),
  })

export type UserValues = z.infer<ReturnType<typeof userSchema>>

export const resetPasswordSchema = z.object({ password: strongPassword })

/** Limits on the role form: blank means "no limit". */
const limit = (max: number | null, message: string) =>
  z.string().trim().refine((v) => v === '' || (/^\d+(\.\d{1,2})?$/.test(v) && (max === null || Number(v) <= max)), message)

export const roleSchema = z.object({
  name: z.string().trim().min(1, 'Enter the role name.').max(100, 'Use at most 100 characters.'),
  description: z.string().trim().max(500, 'Use at most 500 characters.'),
  canSeeCost: z.boolean(),
  maxDiscountPercent: limit(100, 'Enter a discount between 0 and 100, or leave it blank for no limit.'),
  poApprovalLimit: limit(null, 'Enter an amount in rupees, or leave it blank for no limit.'),
  grants: z.array(z.object({ screenKey: z.string(), actions: z.array(z.string()), scope: z.enum(['Own', 'Branch', 'All']) })),
})

export type RoleValues = z.infer<typeof roleSchema>

/** Settings → Numbering (task 0.9): the same format rules as the API (Domain/Numbering/NumberFormat.cs). */
export const numberingSchema = z
  .object({
    format: z.string(),
    perBranch: z.boolean(),
    counters: z.array(z.object({ next: z.string().trim(), lastUsed: z.number().nullable() })),
  })
  .superRefine((v, ctx) => {
    const formatError = checkFormat(v.format, v.perBranch)
    if (formatError) ctx.addIssue({ code: 'custom', path: ['format'], message: formatError })
    v.counters.forEach((c, i) => {
      const n = Number(c.next)
      if (!/^\d+$/.test(c.next) || n < 1 || n > MAX_NUMBER)
        ctx.addIssue({ code: 'custom', path: ['counters', i, 'next'], message: 'Enter a whole number from 1 to 999999999.' })
      else if (c.lastUsed !== null && n <= c.lastUsed)
        ctx.addIssue({ code: 'custom', path: ['counters', i, 'next'], message: `Must be more than ${c.lastUsed}, the last number already used.` })
    })
  })

export type NumberingValues = z.infer<typeof numberingSchema>

/** Settings → Tax (task 0.10): a GST rate from 0 to 100 with at most two decimals. */
export const taxRateSchema = z.object({
  rate: z.string().trim().refine((v) => parseRate(v) !== null, 'Enter a rate from 0 to 100, like 18 or 0.25.'),
  isActive: z.boolean(),
})

export type TaxRateValues = z.infer<typeof taxRateSchema>

/** HSN (goods) or SAC (services) code: 4, 6 or 8 digits; spaces are allowed while typing. */
export const hsnSchema = z.object({
  code: z.string().refine((v) => normalizeHsn(v) !== null, 'Enter 4, 6 or 8 digits, like 4819 or 995468.'),
  description: z.string().trim().min(1, 'Enter a short description.').max(200, 'Keep it to 200 characters or fewer.'),
  defaultTaxRateId: z.string(),
  isActive: z.boolean(),
})

export type HsnValues = z.infer<typeof hsnSchema>

/** Settings → Lists: one item of a simple list. */
export const masterItemSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Keep the name to 100 characters or fewer.'),
  code: z.string().trim().max(20, 'Keep the code to 20 characters or fewer.'),
  isActive: z.boolean(),
})

export type MasterItemValues = z.infer<typeof masterItemSchema>

/** Settings → Workflow: the rules card (task 0.11). Numbers are typed as text and checked here. */
export const workflowRulesSchema = z.object({
  quoteValidityDays: z.string().trim().regex(/^\d{1,3}$/, 'Enter whole days.').refine((v) => Number(v) >= 1 && Number(v) <= 365, 'Enter 1 to 365 days.'),
  advancePercent: z.string().trim().refine((v) => parseRate(v) !== null, 'Enter a % from 0 to 100, at most two decimals.'),
  allowNegativeStock: z.boolean(),
  followUpRequired: z.boolean(),
  maxAttachmentMb: z.string().trim().regex(/^\d{1,2}$/, 'Enter whole MB.').refine((v) => Number(v) >= 1 && Number(v) <= 50, 'Enter 1 to 50 MB.'),
})

export type WorkflowRulesValues = z.infer<typeof workflowRulesSchema>

/** Settings → Workflow: one production stage. */
export const stageSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Keep the name to 100 characters or fewer.'),
  standardDays: z.string().refine((v) => parseHalfDays(v) !== null, 'Enter days in half-day steps, from 0.5 to 365.'),
  isActive: z.boolean(),
  isQc: z.boolean(),
})

export type StageValues = z.infer<typeof stageSchema>

/** Settings → Templates: one message's texts; blanks must be ones this message knows. */
export function messageSchema(allowed: string[]) {
  const text = (label: string, max: number) =>
    z
      .string()
      .trim()
      .min(1, `Enter the ${label}.`)
      .max(max, `Keep it to ${max} characters or fewer.`)
      .superRefine((v, ctx) => {
        const unknown = unknownPlaceholders(v, allowed)
        if (unknown.length > 0) ctx.addIssue({ code: 'custom', message: `${unknown.join(', ')} is not a blank this message knows.` })
      })
  return z.object({
    whatsAppText: text('WhatsApp text', 1000),
    emailSubject: text('email subject', 200),
    emailBody: text('email text', 4000),
  })
}

export type MessageValues = z.infer<ReturnType<typeof messageSchema>>

/** Settings → Templates: print options of one document. */
export const printLayoutSchema = z.object({
  logo: z.enum(['Left', 'Centre', 'Right']),
  showSignature: z.boolean(),
  showBankDetails: z.boolean(),
  terms: z.string().max(4000, 'Keep the terms to 4000 characters or fewer.'),
  footer: z.string().max(500, 'Keep the footer to 500 characters or fewer.'),
})

export type PrintLayoutValues = z.infer<typeof printLayoutSchema>

/** Settings → Notifications: one alert rule. `days` is typed as text; checked only for alerts with a timing. */
export function alertSchema(timed: boolean) {
  return z
    .object({
      isOn: z.boolean(),
      notifyResponsible: z.boolean(),
      emailCopy: z.boolean(),
      whatsAppCopy: z.boolean(),
      days: z.string().trim(),
      roleIds: z.array(z.number()),
      userIds: z.array(z.number()),
    })
    .superRefine((v, ctx) => {
      if (timed && !(/^\d{1,2}$/.test(v.days) && Number(v.days) <= 90))
        ctx.addIssue({ code: 'custom', path: ['days'], message: 'Enter 0 to 90 days.' })
      if (v.isOn && !v.notifyResponsible && v.roleIds.length === 0 && v.userIds.length === 0)
        ctx.addIssue({ code: 'custom', path: ['roleIds'], message: 'Choose who receives this alert, or switch it off.' })
    })
}

export type AlertValues = z.infer<ReturnType<typeof alertSchema>>
