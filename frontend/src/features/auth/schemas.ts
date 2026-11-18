import { z } from 'zod'
import { strongPassword } from '../../shared/lib/rules'

// Same rules as the API's validators (Application/Auth/AuthContracts.cs). The server checks again.

export const signInSchema = z.object({
  login: z.string().trim().min(1, 'Enter your email or mobile number.').max(200, 'Use at most 200 characters.'),
  password: z.string().min(1, 'Enter your password.').max(128, 'Use at most 128 characters.'),
  keepSignedIn: z.boolean(),
})

export type SignInValues = z.infer<typeof signInSchema>

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword: strongPassword,
    confirm: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.newPassword && v.newPassword === v.currentPassword)
      ctx.addIssue({ code: 'custom', path: ['newPassword'], message: 'Choose a password different from the current one.' })
    if (v.confirm !== v.newPassword) ctx.addIssue({ code: 'custom', path: ['confirm'], message: 'The two new passwords do not match.' })
  })

export type ChangePasswordValues = z.infer<typeof changePasswordSchema>
