import { useEffect, useSyncExternalStore } from 'react'
import type { DesignProp } from '../../../design-library/designLibraryApi'
import type { Library } from '../look'
import type { ThumbMaker } from './thumbMaker'

// Task K.2a: small pictures of the props from their own 3D models, for props without a photo. Made one at a time while the browser
// is idle, by one hidden renderer that is let go when the queue is empty; the pictures stay until the page is closed. The 3D code
// is only loaded when a picture is needed.

const made = new Map<string, string>()
const queue = new Map<string, { prop: DesignProp; library: Library; wanted: number; failed?: boolean }>()
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
const idle = () => new Promise<void>((go) => { if ('requestIdleCallback' in window) window.requestIdleCallback(() => go(), { timeout: 1500 }); else setTimeout(go, 60) })

// What did not come, after every try of patient.ts, is asked for again when the browser is back online.
if (typeof window !== 'undefined') window.addEventListener('online', () => {
  if (![...queue.values()].some((q) => q.failed)) return
  queue.forEach((q) => { q.failed = false })
  void work()
})
const nextUp = () => [...queue].find(([, q]) => !q.failed)

let busy = false
async function work() {
  if (busy || !nextUp()) return
  busy = true
  let maker: ThumbMaker | null = null
  try {
    maker = (await import('./thumbMaker')).thumbMaker()
    for (let next = nextUp(); next; next = nextUp()) {
      const [key, wish] = next
      await idle()
      if (!queue.has(key)) continue // scrolled away meanwhile
      const picture = await maker.make(wish.prop, wish.library).catch(() => null)
      if (!picture) { wish.failed = true; continue }
      queue.delete(key)
      made.set(key, picture)
      listeners.forEach((f) => f())
    }
  } catch {
    queue.forEach((q) => { q.failed = true }) // no 3D in this browser: the drawn stand-ins stay
  } finally {
    maker?.dispose()
    busy = false
  }
}

/** A small see-through picture of a prop from its own 3D model; null while it is being made, or when it cannot be. `inView`: false for a tile that is not on the screen yet. */
export function usePropThumb(prop: DesignProp, library: Library, inView = true): string | null {
  const key = `${prop.id}|${prop.version}`
  const possible = inView && prop.source === 'Uploaded'
  useEffect(() => {
    if (!possible || made.has(key)) return
    const waiting = queue.get(key)
    if (waiting) waiting.wanted++
    else queue.set(key, { prop, library, wanted: 1 })
    void work()
    return () => {
      const mine = queue.get(key)
      if (mine && --mine.wanted < 1) queue.delete(key)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says which model it is; the lists may be new objects at each render
  }, [key, possible])
  return useSyncExternalStore(subscribe, () => made.get(key) ?? null)
}
