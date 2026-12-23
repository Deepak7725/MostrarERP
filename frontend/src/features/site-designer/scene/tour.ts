import { along, inRoom, outward, tracePlan, type Point } from '../plan/plan'
import { freeUnitParts, shapesOverlap, wallUnitCorners } from '../plan/units'
import type { SceneUnit, SceneWall } from './look'
import { distanceToSegment, walkStart, wallSegments, yawOf, type WalkPose } from './walk'

// Task F.39: what Present shows by itself. The tour is a row of short, straight camera moves with a fade between them, so it
// never has to find its way round a counter: in from the entrance, then along every wall with units. Plan mm in and out.

export interface Shot {
  from: WalkPose
  to: WalkPose
  pitch: number
  seconds: number
}

/** The camera keeps this far from the walls and the units (mm). */
const CLEAR_MM = 250
const STEP_MM = 250
const IN_MAX_MM = 6000
/** How far from a wall it is filmed (mm), the best distance first: far enough to see a whole showcase. */
const [NEAREST_MM, BEST_MM, FARTHEST_MM] = [1000, 3000, 5000]
const DISTANCES = Array.from({ length: (FARTHEST_MM - NEAREST_MM) / STEP_MM + 1 }, (_, k) => NEAREST_MM + k * STEP_MM).sort((a, b) => Math.abs(a - BEST_MM) - Math.abs(b - BEST_MM))
const SPEED_MM = 650
/** Looking a little down, at the shelves. */
const PITCH = -0.1
/** The picture fades out and in for this long at each end of a shot (seconds). */
export const FADE_S = 0.6

const seconds = (a: Point, b: Point) => Math.min(16, Math.max(6, Math.hypot(b.x - a.x, b.y - a.y) / SPEED_MM))

export function tourShots(walls: SceneWall[], freeUnits: SceneUnit[]): Shot[] {
  const { points } = tracePlan(walls)
  const segments = wallSegments(walls)
  const solid = [
    ...walls.flatMap((w, i) => w.units.map((u) => wallUnitCorners(points[i]!, points[i + 1]!, u))),
    ...freeUnits.flatMap((u) => freeUnitParts({ ...u, topShape: u.topShape ?? 'Flat' })),
  ]
  const isFree = (p: Point) => {
    const body = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: p.x + x! * CLEAR_MM, y: p.y + y! * CLEAR_MM }))
    return inRoom(points, p) && segments.every((s) => distanceToSegment(p, s) >= CLEAR_MM) && !solid.some((s) => shapesOverlap(body, s))
  }
  const wayFree = (a: Point, b: Point) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / STEP_MM))
    return Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })).every(isFree)
  }

  // In from the entrance, straight on while the way is free.
  const start = walkStart(walls)
  let inside: WalkPose = start
  for (let d = STEP_MM; d <= IN_MAX_MM; d += STEP_MM) {
    const next = { ...start, x: start.x - Math.sin(start.yaw) * d, y: start.y - Math.cos(start.yaw) * d }
    if (!isFree(next)) break
    inside = next
  }
  const shots: Shot[] = [{ from: start, to: inside, pitch: PITCH / 2, seconds: seconds(start, inside) }]

  // Along each wall with units, facing it (over a counter, if one stands between).
  walls.forEach((w, i) => {
    if (!w.units.length) return
    const [a, b] = [points[i]!, points[i + 1]!]
    const out = outward(a, b)
    const [left, right] = [Math.min(...w.units.map((u) => u.fromLeftMm)), Math.max(...w.units.map((u) => u.fromLeftMm + u.widthMm))]
    for (const trim of [0.2, 0.35, 0.5]) { // a shorter way, then standing still, where the full one is blocked
      const ends = [left + (right - left) * trim, right - (right - left) * trim].map((d) => along(a, b, d))
      for (const back of DISTANCES) {
        const [from, to] = ends.map((p) => ({ x: p.x - out.x * back, y: p.y - out.y * back, yaw: yawOf(out.x, out.y) })) as [WalkPose, WalkPose]
        if (!wayFree(from, to)) continue
        shots.push({ from, to, pitch: PITCH, seconds: seconds(from, to) })
        return
      }
    }
  })

  // Nothing on the walls: one slow look round.
  if (shots.length === 1) shots.push({ from: inside, to: { ...inside, yaw: inside.yaw + 2 * Math.PI }, pitch: PITCH / 2, seconds: 16 })
  return shots
}

/** Where the camera is after `time` seconds (the tour starts again at its end), and how dark the picture is (0 clear, 1 black). */
export function tourAt(shots: Shot[], time: number): { pose: WalkPose & { pitch: number }; dark: number } {
  let t = time % shots.reduce((sum, s) => sum + s.seconds, 0)
  const shot = shots.find((s) => (t < s.seconds ? true : ((t -= s.seconds), false))) ?? shots[0]!
  const k = t / shot.seconds
  const mix = (a: number, b: number) => a + (b - a) * k
  return {
    pose: { x: mix(shot.from.x, shot.to.x), y: mix(shot.from.y, shot.to.y), yaw: mix(shot.from.yaw, shot.to.yaw), pitch: shot.pitch },
    dark: Math.max(0, 1 - Math.min(t, shot.seconds - t) / FADE_S),
  }
}
