import { along, inRoom, outward, tracePlan, type Point } from '../plan/plan'
import type { SceneWall } from './look'

// Walk mode (task D.6, docs/06 §6). Decided 27 Nov 2026: the walk starts just inside the Entrance looking in (the room
// centre when there is none); only the walls stop the walker (units can be passed through). Plan mm in, plan mm out.

/** How close the walker may come to a wall's inside face (mm). */
export const WALL_GAP_MM = 300
/** How far inside the Entrance the walk starts (mm). */
export const STEP_IN_MM = 800

export interface WalkPose {
  /** Plan position in mm (the scene's x and z). */
  x: number
  y: number
  /** Turn about the vertical axis in radians; 0 looks along the plan's -y. */
  yaw: number
}

/** The yaw that looks along a plan direction (dx, dy): a camera at yaw t looks along (-sin t, -cos t). */
export const yawOf = (dx: number, dy: number) => Math.atan2(-dx, -dy)

/** Where the walk starts: just inside the first Entrance, looking into the room; else the room centre looking at the first wall. */
export function walkStart(walls: SceneWall[]): WalkPose {
  const plan = tracePlan(walls)
  for (let i = 0; i < walls.length; i++) {
    const entrance = walls[i]!.openings.find((o) => o.type === 'Entrance')
    if (!entrance) continue
    const [a, b] = [plan.points[i]!, plan.points[i + 1]!]
    const mid = along(a, b, entrance.fromLeftMm + entrance.widthMm / 2)
    const out = outward(a, b)
    return { x: mid.x - out.x * STEP_IN_MM, y: mid.y - out.y * STEP_IN_MM, yaw: yawOf(-out.x, -out.y) }
  }
  const { minX, minY, maxX, maxY } = plan.bounds
  const centre = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
  if (walls.length === 0) return { ...centre, yaw: 0 }
  const target = along(plan.points[0]!, plan.points[1]!, walls[0]!.lengthMm / 2)
  return { ...centre, yaw: yawOf(target.x - centre.x, target.y - centre.y) }
}

/** The inside faces of the walls as segments (an Entrance does not let the walker out either). */
export function wallSegments(walls: SceneWall[]): [Point, Point][] {
  const { points } = tracePlan(walls)
  return walls.map((_, i) => [points[i]!, points[i + 1]!])
}

export function distanceToSegment(p: Point, [a, b]: [Point, Point]) {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** A step is fine when it keeps the gap to every wall, or at least does not come closer to one it is already too near. */
const allowed = (segments: [Point, Point][], from: Point, to: Point) =>
  segments.every((s) => {
    const d = distanceToSegment(to, s)
    return d >= WALL_GAP_MM || d >= distanceToSegment(from, s)
  })

/** Moves from → to, sliding along a wall when the straight step would go too near it. */
export function stepWithin(segments: [Point, Point][], from: Point, to: Point): Point {
  if (allowed(segments, from, to)) return to
  const alongX = { x: to.x, y: from.y }
  if (allowed(segments, from, alongX)) return alongX
  const alongY = { x: from.x, y: to.y }
  if (allowed(segments, from, alongY)) return alongY
  return from
}

/** Task F.39: the ceiling lights hang this far apart, and at least this far from a wall. */
export const LAMP_SPACING_MM = 1500
const FROM_WALL_MM = 500

/** Where the lights hang (plan mm): an even grid in the middle of the room, none outside it or close to a wall. */
export function lampSpots(points: Point[]): Point[] {
  const walls = points.slice(1).map((b, i) => [points[i]!, b] as [Point, Point])
  const row = (values: number[]) => {
    const [low, high] = [Math.min(...values), Math.max(...values)]
    const n = Math.max(1, Math.floor((high - low - 2 * FROM_WALL_MM) / LAMP_SPACING_MM) + 1)
    return Array.from({ length: n }, (_, k) => (low + high) / 2 + (k - (n - 1) / 2) * LAMP_SPACING_MM)
  }
  const [xs, ys] = [row(points.map((p) => p.x)), row(points.map((p) => p.y))]
  return xs.flatMap((x) => ys.map((y) => ({ x, y }))).filter((p) => inRoom(points, p) && walls.every((w) => distanceToSegment(p, w) >= FROM_WALL_MM))
}
