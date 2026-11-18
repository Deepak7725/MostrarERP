import { z } from 'zod'

/** Same rule as the API's Rules.StrongPassword: 8+ characters with a letter and a number (decided 18 Nov 2026). */
export const strongPassword = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(128, 'Use at most 128 characters.')
  .regex(/\p{L}/u, 'Include at least one letter.')
  .regex(/\d/, 'Include at least one number.')

export const PASSWORD_HINT = 'At least 8 characters, with a letter and a number.'
