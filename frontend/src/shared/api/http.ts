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

/**
 * Split hosting (CLAUDE.md "Deployment shape"): the API's address, set at build time in VITE_API_URL
 * (e.g. https://apimostrar.sabareeza.com). Empty = the app's own address (dev proxy, combined release).
 */
const API_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')

/** The full address of an API path ("/api/..."), for fetch calls, pictures and links. Full addresses pass unchanged. */
export const apiUrl = (path: string): string => (path.startsWith('/') ? API_BASE + path : path)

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

const staleRecord = new EventTarget()

/** Called when a save is refused because someone else changed the record (code "stale"): what is on the screen is old. */
export const onStaleRecord = (listener: () => void) => staleRecord.addEventListener('stale', listener)

let renewing: Promise<boolean> | null = null

/**
 * Swaps the renewal cookie for fresh cookies. One renewal at a time: within this tab through a shared promise,
 * and across tabs through a browser lock, because each renewal key works only once.
 * False = the server refused it: the session is over. No answer (connection dropped, server restarting) rejects instead:
 * the session may be fine, so nobody is signed out for it (task F.33).
 */
export function renewSession(): Promise<boolean> {
  renewing ??= (async () => {
    try {
      const call = async () => {
        const { ok, status } = await send('/api/auth/refresh', { method: 'POST', signal: AbortSignal.timeout(30_000) })
        if (!ok && (status === 429 || status >= 500)) throw unreachable()
        return ok
      }
      return typeof navigator !== 'undefined' && navigator.locks
        ? await navigator.locks.request('mostrar-session-renewal', call)
        : await call()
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

/** Reads a file from the API, with the name the server gives it. Same session renewal and error handling as apiFetch. */
export async function fetchFile(path: string): Promise<{ blob: Blob; name: string | null }> {
  let response = await send(path, {})
  if (response.status === 401) {
    if (await renewSession()) response = await send(path, {})
    else sessionEnded.dispatchEvent(new Event('ended'))
  }
  if (!response.ok) await read(response) // rejects with the server's message
  return { blob: await response.blob(), name: fileNameOf(response.headers.get('content-disposition')) }
}

/** Downloads a file the API builds (Excel export, an attachment) and hands it to the browser as a saved file. */
export async function downloadFile(path: string): Promise<void> {
  const { blob, name } = await fetchFile(path)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name ?? 'download'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Reads the name from Content-Disposition, preferring the UTF-8 form ("filename*=UTF-8''Users%2019-Nov-2026.xlsx"). */
export function fileNameOf(header: string | null): string | null {
  if (!header) return null
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1].trim())
    } catch {
      /* fall through to the plain name */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain?.[1]?.trim() ?? null
}

/** Builds "a=1&b=x" from the filled-in values only (empty strings, null and false are left out). */
export function queryString(values: Record<string, string | number | boolean | null | undefined>): string {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === false) continue
    const text = String(value).trim()
    if (text) q.set(key, text)
  }
  return q.toString()
}

async function send(path: string, init: FetchInit): Promise<Response> {
  try {
    // credentials: the sign-in cookies also travel when the API has its own address (same site, split hosting).
    return await fetch(apiUrl(path), {
      credentials: 'include',
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      // FormData (file uploads) sets its own multipart header; everything else is JSON.
      headers: init.body === undefined || init.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : init.body instanceof FormData ? init.body : JSON.stringify(init.body),
      signal: init.signal,
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw unreachable()
  }
}

const unreachable = () => new ApiError(0, { title: 'The server could not be reached', detail: 'The server could not be reached. Check the internet connection and try again.' })

async function read<T>(response: Response): Promise<T> {

  if (response.status === 204) return undefined as T
  const isJson = response.headers.get('content-type')?.includes('json') ?? false
  const body: unknown = isJson ? await response.json() : undefined
  if (!response.ok) {
    const problem = (body as ProblemDetails | undefined) ?? { status: response.status, title: response.statusText }
    if (response.status === 429) problem.detail ??= 'Too many attempts. Wait a minute and try again.'
    if (problem.code === 'stale') staleRecord.dispatchEvent(new Event('stale'))
    throw new ApiError(response.status, problem)
  }
  return body as T
}
