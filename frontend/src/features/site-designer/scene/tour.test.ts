import { describe, expect, it } from 'vitest'
import type { SceneUnit, SceneWall } from './look'
import { FADE_S, tourAt, tourShots } from './tour'
import { lampSpots, walkStart } from './walk'

const unit = (fromLeftMm: number, more: Partial<SceneUnit> = {}) => ({ fromLeftMm, widthMm: 1500, depthMm: 600, heightMm: 2100, fromFloorMm: 0, topShape: 'Flat', placements: [], ...more }) as unknown as SceneUnit
const wall = (lengthMm: number, more: Partial<SceneWall> = {}): SceneWall => ({ name: 'W', lengthMm, heightMm: 3000, cornerDegrees: 90, colourId: null, openings: [], units: [], ...more })
const entrance = { type: 'Entrance' as const, name: null, fromLeftMm: 1900, widthMm: 1200, fromFloorMm: 0, heightMm: null }

// 5 × 4 m: units on the back (y = 0) and the right wall (x = 5000), the entrance in the front.
const room = () => [wall(5000, { units: [unit(0), unit(1500), unit(3000)] }), wall(4000, { units: [unit(800)] }), wall(5000, { openings: [entrance] }), wall(4000)]
const counter = unit(0, { widthMm: 2000, depthMm: 500, xMm: 2500, yMm: 2000, rotationDegrees: 0 })

describe('the tour of Present', () => {
  it('comes in at the entrance, then films each wall with units, facing it', () => {
    const shots = tourShots(room(), [])
    expect(shots).toHaveLength(3)
    expect(shots[0]!.from).toEqual(walkStart(room()))
    const facing = shots.slice(1).map((s) => [-Math.sin(s.from.yaw), -Math.cos(s.from.yaw)].map(Math.round))
    expect(facing).toEqual([[0, -1], [1, -0]])
  })

  it('never goes through a counter, a unit or a wall', () => {
    const shots = tourShots(room(), [counter])
    expect(shots).toHaveLength(3)
    const total = shots.reduce((sum, s) => sum + s.seconds, 0)
    for (let t = 0; t < total; t += 0.25) {
      const { x, y } = tourAt(shots, t).pose
      expect(x > 200 && x < 4800 && y > 600 && y < 3800).toBe(true)
      expect(x > 1500 && x < 3500 && y > 1750 && y < 2250).toBe(false)
    }
  })

  it('looks round slowly when there is nothing on the walls', () => {
    const shots = tourShots([wall(5000), wall(4000), wall(5000, { openings: [entrance] }), wall(4000)], [])
    expect(shots.at(-1)!.to.yaw - shots.at(-1)!.from.yaw).toBeCloseTo(2 * Math.PI)
  })

  it('is dark between two shots, clear in the middle, and starts again', () => {
    const shots = tourShots(room(), [])
    const first = shots[0]!.seconds
    expect(tourAt(shots, first).dark).toBeCloseTo(1)
    expect(tourAt(shots, first / 2).dark).toBe(0)
    expect(tourAt(shots, first + FADE_S).dark).toBeCloseTo(0)
    const total = shots.reduce((sum, s) => sum + s.seconds, 0)
    expect(tourAt(shots, total + 2).pose).toEqual(tourAt(shots, 2).pose)
  })
})

describe('ceiling lights', () => {
  it('hang inside the room only, in an L-shaped one too', () => {
    const l = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 3000 }, { x: 3000, y: 3000 }, { x: 3000, y: 6000 }, { x: 0, y: 6000 }, { x: 0, y: 0 }]
    const spots = lampSpots(l)
    expect(spots.length).toBeGreaterThan(4)
    expect(spots.every((p) => p.x >= 500 && p.y >= 500 && !(p.x > 2500 && p.y > 2500))).toBe(true)
  })
})
