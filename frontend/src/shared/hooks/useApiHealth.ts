import { useEffect, useState } from 'react'
import { apiUrl } from '../api/http'

export type ApiHealth = 'checking' | 'ok' | 'down'

/** Polls the API's /health endpoint (every 30s by default) for the top bar's connection dot. */
export function useApiHealth(intervalMs = 30_000): ApiHealth {
  const [health, setHealth] = useState<ApiHealth>('checking')

  useEffect(() => {
    let cancelled = false
    let controller = new AbortController()

    const check = async () => {
      controller.abort()
      controller = new AbortController()
      try {
        const r = await fetch(apiUrl('/health'), { signal: controller.signal, cache: 'no-store' })
        if (!cancelled) setHealth(r.ok ? 'ok' : 'down')
      } catch (e) {
        if (!cancelled && !(e instanceof DOMException && e.name === 'AbortError')) setHealth('down')
      }
    }

    void check()
    const timer = window.setInterval(check, intervalMs)
    const onOnline = () => void check()
    window.addEventListener('online', onOnline)
    return () => {
      cancelled = true
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('online', onOnline)
    }
  }, [intervalMs])

  return health
}
