/**
 * Minimal API client. Every error from the server is RFC 7807 ProblemDetails (CLAUDE.md);
 * this turns it into an ApiError with the field errors keyed like the request JSON ("owner.email").
 */

export interface ProblemDetails {
  type?: string
  title?: string
  status?: number
  detail?: string
  traceId?: string
  /** Sign-in refusals: "wrong-login", "locked", "inactive", "session-ended". */
  code?: string
  errors?: Record<string, string[]>
}

export class ApiError extends Error {
  readonly status: number
  readonly problem: ProblemDetails
  readonly fieldErrors: Record<string, string>

  constructor(status: number, problem: ProblemDetails) {
    super(problem.detail ?? problem.title ?? `Request failed (${status})`)
    this.name = 'ApiError'
    this.status = status
    this.problem = problem
    this.fieldErrors = Object.fromEntries(Object.entries(problem.errors ?? {}).map(([k, v]) => [k, v[0] ?? '']))
  }
}

interface FetchInit {
  method?: string
  body?: unknown
  signal?: AbortSignal
}

/** Sign-in endpoints answer 401 for their own reasons; renewing the session would not help them. */
const NO_RENEW = new Set(['/api/auth/sign-in', '/api/auth/refresh', '/api/auth/sign-out'])

const sessionEnded = new EventTarget()

/**
 * Called when the session could not be renewed (signed out elsewhere, password changed, 30 days passed…).
 * The app then goes back to the sign-in page. Returns a function that stops listening.
 */
export function onSessionEnded(listener: () => void): () => void {
  sessionEnded.addEventListener('ended', listener)
  return () => sessionEnded.removeEventListener('ended', listener)
}

let renewing: Promise<boolean> | null = null

/**
 * Swaps the renewal cookie for fresh cookies. One renewal at a time: within this tab through a shared promise,
 * and across tabs through a browser lock, because each renewal key works only once.
 */
export function renewSession(): Promise<boolean> {
  renewing ??= (async () => {
    try {
      const call = async () => (await fetch('/api/auth/refresh', { method: 'POST' })).ok
      return typeof navigator !== 'undefined' && navigator.locks
        ? await navigator.locks.request('mostrar-session-renewal', call)
        : await call()
    } catch {
      return false
    } finally {
      renewing = null
    }
  })()
  return renewing
}

/**
 * Calls the API. Resolves with the JSON body (or undefined for 204); rejects with ApiError on 4xx/5xx.
 * The sign-in cookies travel automatically. When the 15-minute access token has run out (401), the session is
 * renewed once and the call repeated; if renewal fails, listeners of onSessionEnded hear about it.
 */
export async function apiFetch<T>(path: string, init: FetchInit = {}): Promise<T> {
  let response = await send(path, init)
  if (response.status === 401 && !NO_RENEW.has(path)) {
    if (await renewSession()) {
      response = await send(path, init)
    } else {
      sessionEnded.dispatchEvent(new Event('ended'))
    }
  }
  return read<T>(response)
}

async function send(path: string, init: FetchInit): Promise<Response> {
  try {
    return await fetch(path, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      // FormData (file uploads) sets its own multipart header; everything else is JSON.
      headers: init.body === undefined || init.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : init.body instanceof FormData ? init.body : JSON.stringify(init.body),
      signal: init.signal,
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(0, { title: 'The server could not be reached', detail: 'Check that the API is running and try again.' })
  }
}

async function read<T>(response: Response): Promise<T> {

  if (response.status === 204) return undefined as T
  const isJson = response.headers.get('content-type')?.includes('json') ?? false
  const body: unknown = isJson ? await response.json() : undefined
  if (!response.ok) {
    const problem = (body as ProblemDetails | undefined) ?? { status: response.status, title: response.statusText }
    if (response.status === 429) problem.detail ??= 'Too many attempts. Wait a minute and try again.'
    throw new ApiError(response.status, problem)
  }
  return body as T
}
