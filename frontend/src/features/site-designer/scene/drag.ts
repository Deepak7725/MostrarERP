import { M } from './geometry'
import type { Move } from './landing'

// Task F.15 (owner, 21 Dec 2026): a tray group or a prop group dragged in the editor's 3D view moves in the same 10 mm steps
// as the F.14 arrows, each one checked by the stick-out guard, so it stops at the last spot that fits.

/** Which group was pressed: the unit's form path, then the tray group, the prop placement or the base, and the unit's turn (radians). */
export interface GroupHit {
  unit: `walls.${number}.units.${number}` | `freeUnits.${number}`
  tray?: number
  placement?: number
  /** Task F.22: the one prop of the placement that moves; missing = its whole row. */
  piece?: number
  /** Task F.23: the base or sub-base (0…) that moves, left and right only, with everything on it. */
  base?: number
  rotationY: number
}

/** The editor's side of a drag: canDrag says whether this group may be dragged. */
export interface GroupDrag {
  canDrag: (hit: GroupHit) => boolean
  /** Task F.52: one drag, or one hold of an arrow; the design is only written by its end(). Null = it cannot move. */
  begin: (hit: GroupHit) => Move | null
  /**
   * Task F.25: takes away what was tapped, with Undo: a prop (its whole row when the hit has no piece number), a group of trays
   * (`one`: just one of them), or a base with everything on it.
   */
  onRemove: (hit: GroupHit, one?: boolean) => void
  /**
   * Task F.37: one level up (1) or down (-1), to the next deck or shelf that fits, with Undo. `follow` is told where the thing is in
   * the lists afterwards, after its Undo too: a prop that leaves its row is another line.
   */
  onLevel: (hit: GroupHit, way: 1 | -1, follow: (to: GroupHit, from: GroupHit) => void) => void
  /** Task F.52: opens the Arrange box for the tapped prop's row. */
  onArrange?: (hit: GroupHit) => void
}

export const STEP_MM = 10

/** A move across the floor (world metres) as mm on the unit: dx to its right, dz to its front, rounded to 10 mm steps. */
export function toUnitMm(dX: number, dZ: number, rotationY: number): { dx: number; dz: number } {
  const [c, s] = [Math.cos(rotationY), Math.sin(rotationY)]
  const snap = (v: number) => Math.round(v / M / STEP_MM) * STEP_MM || 0 // || 0: no -0
  return { dx: snap(dX * c - dZ * s), dz: snap(dX * s + dZ * c) }
}

/** How far the group has gone, and the way it was refused on each axis (+1 / -1; 0 = free). */
export interface DragState {
  x: number
  z: number
  blockX: number
  blockZ: number
}

/** The next step (10 mm, or what is left) towards the finger (left-right first), or null when it is there or only blocked ways are left. */
export function nextStep(target: { dx: number; dz: number }, s: DragState): { dx: number; dz: number } | null {
  const step = (left: number) => Math.sign(left) * Math.min(STEP_MM, Math.abs(left)) // a pull to a line ends between two steps (task F.52)
  const [dx, dz] = [step(target.dx - s.x), step(target.dz - s.z)]
  if (dx !== 0 && Math.sign(dx) !== s.blockX) return { dx, dz: 0 }
  if (dz !== 0 && Math.sign(dz) !== s.blockZ) return { dx: 0, dz }
  return null
}

/**
 * Walks the group towards the finger one step at a time: `step` moves it and runs the guard (false = refused and undone).
 * A refused way stays shut until a step on the other axis (sliding past what was in the way) or back the other way succeeds.
 */
export function dragTo(target: { dx: number; dz: number }, s: DragState, step: (dx: number, dz: number) => boolean): DragState {
  let next = { ...s }
  for (let n = 0; n < 1000; n++) { // never more than the level is long; a stop for safety
    const d = nextStep(target, next)
    if (!d) break
    if (step(d.dx, d.dz)) next = { x: next.x + d.dx, z: next.z + d.dz, blockX: 0, blockZ: 0 } // any step that went opens both ways again
    else next = d.dx ? { ...next, blockX: Math.sign(d.dx) } : { ...next, blockZ: Math.sign(d.dz) }
  }
  return next
}
