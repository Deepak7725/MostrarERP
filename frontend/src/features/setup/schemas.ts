import { z } from 'zod'
import { isValidGstin, MOBILE_PATTERN } from '../../shared/lib/india'
import { strongPassword } from '../../shared/lib/rules'

// Same rules as the API's validators (Application/Setup/SetupContracts.cs). The server checks again.

const password = strongPassword

const email = z.string().trim().min(1, 'Enter an email address.').max(200).email('Enter a valid email address, like name@mostrarpack.com.')

const personName = z.string().trim().min(1, 'Enter a name.').max(150, 'Use at most 150 characters.')

export const keySchema = z.object({
  setupKey: z.string().trim().min(1, 'Enter the setup key from the server log.'),
})

export const databaseSchema = z
  .object({
    provider: z.enum(['SqlServer', 'PostgreSql']),
    server: z.string().trim().min(1, 'Enter the server name or address.').max(200),
    port: z.string().trim().regex(/^\d{0,5}$/, 'Port is a number from 1 to 65535.'),
    database: z
      .string()
      .trim()
      .regex(/^[A-Za-z][A-Za-z0-9_]{0,62}$/, 'Use letters, numbers and _ only, starting with a letter (for example mostrar_erp).'),
    windowsAuthentication: z.boolean(),
    username: z.string().trim(),
    password: z.string(),
    trustServerCertificate: z.boolean(),
    requireSsl: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const windows = v.provider === 'SqlServer' && v.windowsAuthentication
    if (!windows && !v.username) ctx.addIssue({ code: 'custom', path: ['username'], message: 'Enter the database user name.' })
    if (!windows && !v.password) ctx.addIssue({ code: 'custom', path: ['password'], message: 'Enter the database password.' })
    if (v.port && (Number(v.port) < 1 || Number(v.port) > 65535))
      ctx.addIssue({ code: 'custom', path: ['port'], message: 'Port is a number from 1 to 65535.' })
  })

export const superAdminSchema = z
  .object({ fullName: personName, email, password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The two passwords are different.' })

export const companySchema = z
  .object({
    name: z.string().trim().min(1, 'Enter the company name.').max(200),
    stateCode: z.string().min(1, "Choose the company's state."),
    gstin: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    if (!v.gstin) return
    if (!isValidGstin(v.gstin)) ctx.addIssue({ code: 'custom', path: ['gstin'], message: 'This GSTIN is not valid. Check the 15 characters.' })
    else if (!v.gstin.startsWith(v.stateCode))
      ctx.addIssue({ code: 'custom', path: ['gstin'], message: "The GSTIN's first two digits must match the state you chose." })
  })

export const ownerSchema = (superAdminEmail: string) =>
  z
    .object({
      fullName: personName,
      email,
      mobile: z.string().trim().regex(MOBILE_PATTERN, 'Enter a 10-digit Indian mobile number, like 98470 12345.'),
      password,
      confirm: z.string(),
    })
    .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The two passwords are different.' })
    .refine((v) => v.email.trim().toLowerCase() !== superAdminEmail.trim().toLowerCase(), {
      path: ['email'],
      message: "Use a different email from the Super Admin's.",
    })

export type KeyValues = z.infer<typeof keySchema>
export type DatabaseValues = z.infer<typeof databaseSchema>
export type SuperAdminValues = z.infer<typeof superAdminSchema>
export type CompanyValues = z.infer<typeof companySchema>
export type OwnerValues = z.infer<ReturnType<typeof ownerSchema>>
