import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiFetch, ApiError, onSessionEnded } from './http'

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

  it('never renews for a refused sign-in', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(401, { detail: 'Email or password is wrong.', code: 'wrong-login' }))
    vi.stubGlobal('fetch', fetchMock)

    const error = await apiFetch('/api/auth/sign-in', { body: { login: 'x', password: 'y' } }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).problem.code).toBe('wrong-login')
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
