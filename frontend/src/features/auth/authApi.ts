import { ApiError, apiFetch } from '../../shared/api/http'

/** The signed-in person (API: SessionUser). Tokens never reach page code: they live in HttpOnly cookies. */
export interface SessionUser {
  id: number
  fullName: string
  email: string
  mobile: string | null
  isSuperAdmin: boolean
  mustChangePassword: boolean
  companyName: string | null
  branchName: string | null
  roles: string[]
}

export interface SignInRequest {
  login: string
  password: string
  keepSignedIn: boolean
}

export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
}

/** TanStack Query key for the session: SessionUser when signed in, null when not. */
export const SESSION_KEY = ['session'] as const

/** Who is signed in, or null. A 401 first tries to renew the session quietly (see apiFetch). */
export async function getSession(signal?: AbortSignal): Promise<SessionUser | null> {
  try {
    return await apiFetch<SessionUser>('/api/auth/me', { signal })
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null
    throw e
  }
}

export const signIn = (request: SignInRequest) => apiFetch<SessionUser>('/api/auth/sign-in', { body: request })

export const changePassword = (request: ChangePasswordRequest) => apiFetch<SessionUser>('/api/auth/change-password', { body: request })

export const signOut = () => apiFetch<void>('/api/auth/sign-out', { method: 'POST' })

/** "Lakshmi Narayanan" → "LN"; one word → its first two letters. */
export function initials(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

/** "Owner", "Owner, Accounts", or "Super Admin" for our team. */
export function roleLabel(user: SessionUser): string {
  if (user.isSuperAdmin) return 'Super Admin'
  return user.roles.length > 0 ? user.roles.join(', ') : 'No role'
}

/** Only same-site paths inside the app are allowed after sign-in (never "//evil.example" or a full URL). */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/login') || next.startsWith('/change-password')) return '/'
  return next
}
