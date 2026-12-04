import { describe, expect, it } from 'vitest'
import { floorPattern, insetOutline, outward, tracePlan } from './plan'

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

describe('floor pattern (task D.19)', () => {
  it('moves the room in by the border, as the PDF does (DesignLayoutTests)', () => {
    const box = insetOutline([{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }], 300).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }))
    expect(box).toEqual([{ x: 300, y: 300 }, { x: 3700, y: 300 }, { x: 3700, y: 2700 }, { x: 300, y: 2700 }])
    const slanted = insetOutline(tracePlan([{ lengthMm: 4000, cornerDegrees: 120 }, { lengthMm: 2000, cornerDegrees: 60 }, { lengthMm: 4000, cornerDegrees: 120 }, { lengthMm: 2000, cornerDegrees: 60 }]).points.slice(0, 4), 300)
    expect(Math.round(slanted[1]!.y)).toBe(300)
  })

  it('puts the inlay in the middle of the plan and leaves out what is 0', () => {
    const points = tracePlan([{ lengthMm: 4000, cornerDegrees: 90 }, { lengthMm: 3000, cornerDegrees: 90 }, { lengthMm: 4000, cornerDegrees: 90 }, { lengthMm: 3000, cornerDegrees: 90 }]).points
    expect(floorPattern(points, 4, { floorInlayMm: 1800 })).toMatchObject({ border: null, inlay: { x: 2000, y: 1500, r: 900 } })
    expect(floorPattern(points, 4, {}).inlay).toBeNull()
  })
})
