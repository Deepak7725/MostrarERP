import { describe, expect, it } from 'vitest'
import { outward, tracePlan } from './plan'

describe('tracePlan', () => {
  it('closes the CMR rectangle: A, B, C and the front, all 90° corners', () => {
    const plan = tracePlan([
      { lengthMm: 18760, cornerDegrees: 90 },
      { lengthMm: 6200, cornerDegrees: 90 },
      { lengthMm: 18760, cornerDegrees: 90 },
      { lengthMm: 6200, cornerDegrees: 90 },
    ])
    expect(plan.gapMm).toBe(0)
    expect(plan.closes).toBe(true)
    expect(plan.points[1]).toEqual({ x: 18760, y: 0 })
    expect(plan.points[2]).toEqual({ x: 18760, y: 6200 })
    expect(plan.bounds).toEqual({ minX: 0, minY: 0, maxX: 18760, maxY: 6200 })
  })

  it('warns when the front is 70 mm short, but not at 50 mm', () => {
    const walls = (front: number) => [
      { lengthMm: 18760, cornerDegrees: 90 },
      { lengthMm: 6200, cornerDegrees: 90 },
      { lengthMm: 18760, cornerDegrees: 90 },
      { lengthMm: front, cornerDegrees: 90 },
    ]
    expect(tracePlan(walls(6130))).toMatchObject({ gapMm: 70, closes: false })
    expect(tracePlan(walls(6150))).toMatchObject({ gapMm: 50, closes: true })
  })

  it('draws an L-shaped room with a 270° corner that sticks in', () => {
    const plan = tracePlan([
      { lengthMm: 6000, cornerDegrees: 90 },
      { lengthMm: 3000, cornerDegrees: 90 },
      { lengthMm: 2000, cornerDegrees: 270 },
      { lengthMm: 2000, cornerDegrees: 90 },
      { lengthMm: 4000, cornerDegrees: 90 },
      { lengthMm: 5000, cornerDegrees: 90 },
    ])
    expect(plan.points[3]).toEqual({ x: 4000, y: 3000 })
    expect(plan.points[4]).toEqual({ x: 4000, y: 5000 })
    expect(plan.closes).toBe(true)
  })

  it('never says a room of fewer than three walls closes', () => {
    expect(tracePlan([]).closes).toBe(false)
    expect(tracePlan([{ lengthMm: 0, cornerDegrees: 90 }]).closes).toBe(false)
  })
})

describe('outward', () => {
  it('points away from the room (up the screen for the first wall)', () => {
    expect(outward({ x: 0, y: 0 }, { x: 10, y: 0 })).toEqual({ x: 0, y: -1 })
  })
})
