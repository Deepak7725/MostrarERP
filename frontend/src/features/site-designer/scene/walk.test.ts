import { describe, expect, it } from 'vitest'
import { STEP_IN_MM, stepWithin, walkStart, wallSegments, WALL_GAP_MM } from './walk'
import type { SceneWall } from './look'

const wall = (name: string, lengthMm: number, openings: SceneWall['openings'] = []): SceneWall =>
  ({ name, lengthMm, heightMm: 3000, cornerDegrees: 90, colourId: null, openings, units: [] })

// 6 m × 4 m room: the first wall runs right along y = 0 and the room lies below it (y > 0).
const room = (entranceOnFirst: boolean) => [
  wall('Front', 6000, entranceOnFirst ? [{ type: 'Entrance', name: null, fromLeftMm: 2000, widthMm: 2000, fromFloorMm: 0, heightMm: null }] : []),
  wall('B', 4000),
  wall('C', 6000),
  wall('D', 4000),
]

/** A camera at yaw t looks along (-sin t, -cos t) on the plan. */
const expectLooksAlong = (yaw: number, dx: number, dy: number) => {
  expect(-Math.sin(yaw)).toBeCloseTo(dx)
  expect(-Math.cos(yaw)).toBeCloseTo(dy)
}

describe('walk mode', () => {
  it('starts just inside the Entrance, looking into the room', () => {
    const start = walkStart(room(true))
    expect(start.x).toBeCloseTo(3000)
    expect(start.y).toBeCloseTo(STEP_IN_MM)
    expectLooksAlong(start.yaw, 0, 1)
  })

  it('without an Entrance starts in the middle, looking at the first wall', () => {
    const start = walkStart(room(false))
    expect([start.x, start.y]).toEqual([3000, 2000])
    expectLooksAlong(start.yaw, 0, -1)
  })

  it('stops at a wall, slides along it, and can step away from it', () => {
    const segments = wallSegments(room(true))
    // Straight into the front wall (even through the Entrance): stays put.
    expect(stepWithin(segments, { x: 3000, y: 400 }, { x: 3000, y: 200 })).toEqual({ x: 3000, y: 400 })
    // At an angle: keeps the sideways part.
    expect(stepWithin(segments, { x: 3000, y: WALL_GAP_MM + 10 }, { x: 3100, y: WALL_GAP_MM - 50 })).toEqual({ x: 3100, y: WALL_GAP_MM + 10 })
    // In the open: moves freely; too close already: may still move away.
    expect(stepWithin(segments, { x: 3000, y: 2000 }, { x: 3200, y: 2100 })).toEqual({ x: 3200, y: 2100 })
    expect(stepWithin(segments, { x: 3000, y: 100 }, { x: 3000, y: 200 })).toEqual({ x: 3000, y: 200 })
  })
})
