// Floor-plan maths for shop designs (task D.2). Everything is in mm, on screen axes (x to the right, y down).
//
// Decided 26 Nov 2026 with the owner: the walls are typed in order around the room, and the front is a wall too.
// We walk clockwise as seen from above: the first wall runs to the right from the first corner, the room is on the
// right-hand side of each wall, and a wall's "left end" (as seen from inside, facing it) is where it starts.
// Each wall's corner angle is the angle inside the room to the next wall: 90 = a normal corner (turn right 90°),
// 270 = a corner that sticks into the room (turn left 90°), 180 = straight on.

import { formatLength, getLengthUnit } from '../../../shared/length/lengthUnit'

/** Gaps up to this many mm still count as "the room closes" (tape measurements are never exact). */
export const CLOSE_TOLERANCE_MM = 50

export interface PlanWall {
  lengthMm: number
  cornerDegrees: number
}

export interface Point {
  x: number
  y: number
}

export interface Plan {
  /** Corner points: [start of wall 1, end of wall 1 = start of wall 2, …, end of the last wall]. */
  points: Point[]
  /** Distance in mm from the end of the last wall back to the first corner. */
  gapMm: number
  closes: boolean
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
}

/** Traces the walls from the first corner and measures how far the last wall ends from it. */
export function tracePlan(walls: PlanWall[]): Plan {
  const points: Point[] = [{ x: 0, y: 0 }]
  let heading = 0 // degrees; 0 = to the right, 90 = down the screen
  let x = 0
  let y = 0
  for (const wall of walls) {
    const length = Number.isFinite(wall.lengthMm) && wall.lengthMm > 0 ? wall.lengthMm : 0
    const rad = (heading * Math.PI) / 180
    x += length * Math.cos(rad)
    y += length * Math.sin(rad)
    points.push({ x: round(x), y: round(y) })
    const corner = Number.isFinite(wall.cornerDegrees) ? wall.cornerDegrees : 90
    heading += 180 - corner
  }
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const gapMm = Math.round(Math.hypot(x, y))
  return {
    points,
    gapMm,
    closes: walls.length >= 3 && gapMm <= CLOSE_TOLERANCE_MM,
    bounds: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) },
  }
}

/** A point `distance` mm along the segment a → b. */
export function along(a: Point, b: Point, distance: number): Point {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if (length === 0) return a
  const t = distance / length
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

/** Unit vector pointing out of the room (to the left of the walking direction). */
export function outward(a: Point, b: Point): Point {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: (b.y - a.y) / length, y: -(b.x - a.x) / length }
}

/** A size for reading in the unit the person chose: "18,760 mm", "1,876 cm" or "738.58 inch". Screens that show it call useLengthUnit() so they redraw. */
export const mm = (value: number) => formatLength(value, getLengthUnit())

/** Removes floating-point dust (cos 90° is not exactly 0). */
const round = (value: number) => Math.round(value * 1000) / 1000 + 0 // + 0 turns -0 into 0
