import { queryOptions } from '@tanstack/react-query'
import { ApiError, apiFetch } from '../../shared/api/http'
import type { DatabaseValues } from './schemas'

export type DatabaseProvider = 'SqlServer' | 'PostgreSql'

export interface DatabaseConnectionInput {
  provider: DatabaseProvider
  server: string
  port: number | null
  database: string
  windowsAuthentication: boolean
  username: string | null
  password: string | null
  trustServerCertificate: boolean
  requireSsl: boolean
}

export interface TestConnectionResult {
  connected: boolean
  databaseExists: boolean
  databaseHasUsers: boolean
  message: string
}

export interface CompleteSetupRequest {
  setupKey: string
  database: DatabaseConnectionInput
  superAdmin: { fullName: string; email: string; password: string }
  company: { name: string; stateCode: string; gstin: string | null }
  owner: { fullName: string; email: string; mobile: string; password: string }
}

/** "required" while setup is open; "done" once the setup API has gone (404); "unknown" when the API is unreachable. */
export type SetupState = 'required' | 'done' | 'unknown'

export async function getSetupState(signal?: AbortSignal): Promise<SetupState> {
  try {
    await apiFetch<{ setupRequired: boolean }>('/api/setup/status', { signal })
    return 'required'
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return 'done'
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    return 'unknown'
  }
}

export const verifyKey = (setupKey: string) => apiFetch<void>('/api/setup/verify-key', { body: { setupKey } })

export const testConnection = (setupKey: string, database: DatabaseConnectionInput) =>
  apiFetch<TestConnectionResult>('/api/setup/test-connection', { body: { setupKey, database } })

export const completeSetup = (request: CompleteSetupRequest) => apiFetch<void>('/api/setup/complete', { body: request })

export const SETUP_STATE_KEY = ['setup-state'] as const

export const setupStateQuery = queryOptions({
  queryKey: SETUP_STATE_KEY,
  queryFn: ({ signal }) => getSetupState(signal),
  staleTime: Infinity,
  retry: false,
})

/** The wizard's database form values as the API expects them (no user/password with a Windows login). */
export function toConnectionInput(v: DatabaseValues): DatabaseConnectionInput {
  const windows = v.provider === 'SqlServer' && v.windowsAuthentication
  return {
    provider: v.provider,
    server: v.server.trim(),
    port: v.port ? Number(v.port) : null,
    database: v.database.trim(),
    windowsAuthentication: windows,
    username: windows ? null : v.username.trim(),
    password: windows ? null : v.password,
    trustServerCertificate: v.provider === 'SqlServer' && v.trustServerCertificate,
    requireSsl: v.provider === 'PostgreSql' && v.requireSsl,
  }
}
