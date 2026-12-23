import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiFetch, ApiError, fetchFile, onSessionEnded } from './http'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

describe('apiFetch session renewal', () => {
  it('renews the session once on 401 and repeats the call', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(401, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 })) // /api/auth/refresh
      .mockResolvedValueOnce(json(200, { ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiFetch<{ ok: boolean }>('/api/leads')).resolves.toEqual({ ok: true })
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/leads', '/api/auth/refresh', '/api/leads'])
  })

  it('shares one renewal between calls that fail together', async () => {
    let refreshes = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/auth/refresh') {
          refreshes++
          await new Promise((r) => setTimeout(r, 10))
          return new Response(null, { status: 204 })
        }
        return refreshes === 0 ? json(401, {}) : json(200, { path })
      }),
    )

    await Promise.all([apiFetch('/api/a'), apiFetch('/api/b'), apiFetch('/api/c')])
    expect(refreshes).toBe(1)
  })

  it('reports a session that cannot be renewed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => (path === '/api/auth/refresh' ? json(401, { code: 'session-ended' }) : json(401, { detail: 'Not signed in' }))),
    )
    const ended = vi.fn()
    const stop = onSessionEnded(ended)

    await expect(apiFetch('/api/leads')).rejects.toBeInstanceOf(ApiError)
    expect(ended).toHaveBeenCalledOnce()
    stop()
  })

  it.each([
    ['the connection drops', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the server restarts', async () => json(503, {})],
  ])('does not end the session when %s during the renewal (task F.33)', async (_, refresh) => {
    vi.stubGlobal('fetch', vi.fn((path: string) => (path === '/api/auth/refresh' ? refresh() : Promise.resolve(json(401, { detail: 'Not signed in' })))))
    const ended = vi.fn()
    const stop = onSessionEnded(ended)

    await expect(apiFetch('/api/leads')).rejects.toMatchObject({ status: 0 })
    expect(ended).not.toHaveBeenCalled()
    stop()
  })

  it('never renews for a refused sign-in', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(401, { detail: 'Email or password is wrong.', code: 'wrong-login' }))
    vi.stubGlobal('fetch', fetchMock)

    const error = await apiFetch('/api/auth/sign-in', { body: { login: 'x', password: 'y' } }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).problem.code).toBe('wrong-login')
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})

describe('fetchFile', () => {
  it('renews the session once on 401 and gives the file and its name, also for a full address', async () => {
    const url = 'https://apimostrar.example.com/api/design/props/7/model?v=3'
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(401, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 })) // /api/auth/refresh
      .mockResolvedValueOnce(new Response('glTF', { headers: { 'Content-Disposition': 'attachment; filename=prop-7.glb' } }))
    vi.stubGlobal('fetch', fetchMock)

    const file = await fetchFile(url)
    expect(file.name).toBe('prop-7.glb')
    expect(file.blob.size).toBe(4)
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([url, '/api/auth/refresh', url])
  })

  it('rejects with the server message when the file is missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(404, { detail: 'The file is missing on the server.' })))
    await expect(fetchFile('/api/x')).rejects.toMatchObject({ status: 404, message: 'The file is missing on the server.' })
  })
})

describe('apiUrl (split hosting)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('keeps relative paths when VITE_API_URL is empty', async () => {
    vi.stubEnv('VITE_API_URL', '')
    const { apiUrl } = await import('./http')
    expect(apiUrl('/api/leads')).toBe('/api/leads')
  })

  it('puts the API address in front, once, and sends the cookies', async () => {
    vi.stubEnv('VITE_API_URL', 'https://apimostrar.example.com/')
    const http = await import('./http')
    expect(http.apiUrl('/health')).toBe('https://apimostrar.example.com/health')
    expect(http.apiUrl(http.apiUrl('/api/x'))).toBe('https://apimostrar.example.com/api/x')
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await http.apiFetch('/api/leads')
    expect(fetchMock).toHaveBeenCalledWith('https://apimostrar.example.com/api/leads', expect.objectContaining({ credentials: 'include' }))
  })
})
