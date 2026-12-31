// A model or picture that did not come over a weak connection is asked for again by itself: after 1, 2, 4, 8 and 16 seconds, and at
// once when the browser is back online. One place for everything the 3D views load: the counter, the shop, the customer's link and
// the small pictures of the props.

const PAUSES_MS = [1000, 2000, 4000, 8000, 16000]

interface AnyLoader<T, R> {
  load: (url: string, onLoad: (it: T) => void, onProgress?: (e: ProgressEvent) => void, onError?: (e: unknown) => void) => R
}
const done = new WeakSet<object>()

/** Asking again cannot help: not there, or no right to see it. */
const isFinal = (e: unknown) => {
  const status = (e as { response?: { status?: number } } | null)?.response?.status ?? 0
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

/** Makes a three.js loader ask again; onError comes only after the last try. The same loader comes back, changed once. */
export function patient<T, R, L extends AnyLoader<T, R>>(loader: L): L {
  if (done.has(loader)) return loader
  done.add(loader)
  const load = loader.load.bind(loader)
  loader.load = (url, onLoad, onProgress, onError) => {
    const ask = (tries: number): R => load(url, onLoad, onProgress, (e) => {
      const pause = PAUSES_MS[tries]
      if (pause === undefined || isFinal(e)) return onError?.(e)
      // The Draco reader keeps a failed download of itself for good.
      const { dracoLoader } = loader as { dracoLoader?: { decoderPending?: unknown } | null }
      if (dracoLoader) dracoLoader.decoderPending = null
      const again = () => {
        clearTimeout(timer)
        window.removeEventListener('online', again)
        ask(tries + 1)
      }
      const timer = setTimeout(again, pause)
      window.addEventListener('online', again)
    })
    return ask(0)
  }
  return loader
}
