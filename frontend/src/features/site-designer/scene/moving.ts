import { useSyncExternalStore } from 'react'
import type { GroupHit } from './drag'
import type { Landing, Move } from './landing'

// Task F.52: what is on the way now, kept outside React's page state, so a drag redraws only the see-through copy and the words.

export interface Moving {
  hit: GroupHit
  move: Move
  at: Landing
  /** Moved with the arrows, not with a finger. */
  arrows: boolean
  /** Let go: only its words stay a moment, to be read. */
  landed?: boolean
}

export function movingStore() {
  let now: Moving | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => now,
    set: (next: Moving | null) => {
      now = next
      listeners.forEach((l) => l())
    },
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
  }
}
export type MovingStore = ReturnType<typeof movingStore>
export const useMoving = (store: MovingStore) => useSyncExternalStore(store.subscribe, store.get)
