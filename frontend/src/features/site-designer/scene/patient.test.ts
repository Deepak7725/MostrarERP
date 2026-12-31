import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { patient } from './patient'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const FAILED = new TypeError('Failed to fetch')
/** A loader whose first `failures` tries go wrong. */
function made(failures: number, error: unknown = FAILED) {
  const load = vi.fn((url: string, onLoad: (it: string) => void, _?: unknown, onError?: (e: unknown) => void) => void (load.mock.calls.length > failures ? onLoad(url) : onError?.(error)))
  return { load, dracoLoader: { decoderPending: 'a failed one' as unknown } }
}
const ask = (loader: ReturnType<typeof made>) => {
  const [asked, came, gone] = [loader.load, vi.fn(), vi.fn()]
  patient(patient(loader)).load('a.glb', came, undefined, gone)
  return { asked, came, gone }
}

it('asks again with growing pauses until it comes', () => {
  const loader = made(3)
  const { asked, came, gone } = ask(loader)
  expect(asked).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1000)
  expect(asked).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(1999)
  expect(asked).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(4001)
  expect(asked).toHaveBeenCalledTimes(4)
  expect(came).toHaveBeenCalledExactlyOnceWith('a.glb')
  expect(gone).not.toHaveBeenCalled()
  expect(loader.dracoLoader.decoderPending).toBeNull()
})

it('asks at once when the browser is back online, and only once', () => {
  const { asked, came } = ask(made(1))
  window.dispatchEvent(new Event('online'))
  expect(came).toHaveBeenCalledTimes(1)
  window.dispatchEvent(new Event('online'))
  vi.runAllTimers()
  expect(asked).toHaveBeenCalledTimes(2)
})

it('says it failed after the last try only', () => {
  const { asked, gone } = ask(made(Infinity))
  vi.advanceTimersByTime(30_999)
  expect(gone).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(gone).toHaveBeenCalledExactlyOnceWith(FAILED)
  expect(asked).toHaveBeenCalledTimes(6)
})

it('does not ask again for what is not there', () => {
  const { asked, gone } = ask(made(Infinity, Object.assign(new Error('404'), { response: { status: 404 } })))
  vi.runAllTimers()
  expect(asked).toHaveBeenCalledTimes(1)
  expect(gone).toHaveBeenCalledTimes(1)
})
