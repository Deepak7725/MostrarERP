import { useEffect, useState } from 'react'
import './App.css'

type ApiState = 'checking' | 'ok' | 'down'

// Task 0.1 placeholder. The real app shell and design system arrive in task 0.1b.
export default function App() {
  const [api, setApi] = useState<ApiState>('checking')

  useEffect(() => {
    const controller = new AbortController()
    fetch('/health', { signal: controller.signal })
      .then((r) => setApi(r.ok ? 'ok' : 'down'))
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setApi('down')
      })
    return () => controller.abort()
  }, [])

  return (
    <main className="placeholder">
      <h1>Mostrar ERP</h1>
      <p>Front end is running.</p>
      <p>
        API health:{' '}
        <strong data-state={api}>
          {api === 'checking' ? 'Checking…' : api === 'ok' ? 'OK' : 'Not reachable'}
        </strong>
      </p>
    </main>
  )
}
