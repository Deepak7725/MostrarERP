import { lazy, Suspense, useState, type ComponentType, type ReactNode } from 'react'
import { PageSkeleton } from '../features/coming-soon/PageSkeleton'

export interface Page {
  (): ReactNode
  /** Fetches the code ahead. A failure is silent: opening the page tries again and says so then. */
  preload: () => Promise<void>
}

/**
 * A page loaded on demand (task H.6). Once its code is here it is drawn at once; React's Suspense would hold its loader on screen
 * for about 300 ms. A failed load goes to CrashPage ("Reload"), as with plain `lazy`.
 */
export function page(load: () => Promise<ComponentType>, fallback: ReactNode = <PageSkeleton />): Page {
  let loaded: ComponentType | null = null
  const fetchCode = async () => (loaded = await load())
  const Lazy = lazy(async () => ({ default: await fetchCode() }))
  function Opened() {
    // Chosen once per opening: going from Lazy to the loaded one would start an open page afresh and lose what was typed.
    const [Shown] = useState(() => loaded ?? Lazy)
    return <Shown />
  }
  const Route = () => <Suspense fallback={fallback}><Opened /></Suspense>
  return Object.assign(Route, { preload: () => (loaded ? Promise.resolve() : fetchCode().then(() => {}, () => {})) })
}
