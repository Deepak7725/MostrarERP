import { createContext } from 'react'
import type { Matrix4, MeshStandardMaterial } from 'three'
import type { GroupHit } from './drag'

/**
 * Task K.2a: how things move in the one-counter picture. A prop, a group of trays or a base always knows where it stands; while
 * something is on its way this says where it is drawn. The shop's picture gives none, so nothing moves there.
 */
export interface PieceMotion {
  /** Anything on its way, or waiting for its model? */
  moving: () => boolean
  /** Where a thing standing at `spot` is drawn now: `spot` itself at rest. `ready` false: its model is not here yet, so it waits unseen. */
  at: (hit: GroupHit, spot: Matrix4, ready: boolean) => Matrix4
  /** A part takes a material: its colour fades from the one the part wore. */
  wear: (role: string, m: MeshStandardMaterial) => void
  /** 0 to 1: how far a standing panel that came at `since` (ms) has risen. */
  risen: (since: number) => number
}

export const MotionContext = createContext<PieceMotion | null>(null)
