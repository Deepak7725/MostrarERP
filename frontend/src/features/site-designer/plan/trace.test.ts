import { describe, expect, it } from 'vitest'
import { tracePlan } from './plan'
import { feetInchesToMm } from '../../../shared/length/lengthUnit'
import { fitToRoom, lineUp, NEW_PICTURE, turned, toPixel, toPlan, wallsFromCorners, withScale } from './trace'

describe('plan picture (task E.10)', () => {
  it('turns pixels into plan mm and back', () => {
    const pic = { ...NEW_PICTURE, mmPerPx: 5, xMm: 100, yMm: -40, angleDegrees: 30 }
    const p = toPlan(pic, { x: 120, y: 80 })
    const back = toPixel(pic, p)
    expect(back.x).toBeCloseTo(120)
    expect(back.y).toBeCloseTo(80)
  })

  it('sets the scale from one known length and keeps the first end in place', () => {
    // Not scaled yet: 1 px is drawn as 1 mm. The two ends are 400 px apart and really 6,000 mm.
    const pic = withScale(NEW_PICTURE, { x: 100, y: 100 }, { x: 500, y: 100 }, 6000)
    expect(pic.mmPerPx).toBe(15)
    const a = toPlan(pic, { x: 100, y: 100 })
    expect([Math.round(a.x), Math.round(a.y)]).toEqual([100, 100])
  })

  it('lines the picture up with wall 1', () => {
    // On the picture wall 1 runs straight down from pixel (50, 50) to (50, 250); it is 4,000 mm.
    const pic = lineUp(NEW_PICTURE, { x: 50, y: 50 }, { x: 50, y: 250 }, 4000)
    expect(pic.mmPerPx).toBe(20)
    const start = toPlan(pic, { x: 50, y: 50 })
    const end = toPlan(pic, { x: 50, y: 250 })
    expect([Math.round(start.x), Math.round(start.y), Math.round(end.x), Math.round(end.y)]).toEqual([0, 0, 4000, 0])
  })

  it('traces a closed room into walls that close, whichever way it was tapped', () => {
    const room = [{ x: 1000, y: 1000 }, { x: 7003, y: 1002 }, { x: 7001, y: 5000 }, { x: 999, y: 4998 }]
    for (const taps of [room, [room[0]!, ...room.slice(1).reverse()]]) {
      const traced = wallsFromCorners(taps, true, NEW_PICTURE)!
      expect(traced.walls).toEqual([
        { lengthMm: 6000, cornerDegrees: 90 },
        { lengthMm: 4000, cornerDegrees: 90 },
        { lengthMm: 6000, cornerDegrees: 90 },
        { lengthMm: 4000, cornerDegrees: 90 },
      ])
      expect(tracePlan(traced.walls).closes).toBe(true)
    }
  })

  it('closes a room photographed at a slight angle (opposite walls differ)', () => {
    // The owner's floor-plan photo: tapped as 12,980 / 8,750 / 12,840 / 8,100 with square corners.
    const taps = [{ x: 0, y: 0 }, { x: 12980, y: 60 }, { x: 12960, y: 8810 }, { x: 120, y: 8100 }]
    const traced = wallsFromCorners(taps, true, NEW_PICTURE)!
    expect(traced.walls.map((w) => w.cornerDegrees)).toEqual([90, 90, 90, 90])
    const [a, b, c, d] = traced.walls.map((w) => w.lengthMm)
    expect(a).toBe(c)
    expect(b).toBe(d)
    expect(tracePlan(traced.walls).closes).toBe(true)
  })

  it('keeps a corner that sticks into the room and moves the picture with the first wall', () => {
    // An L: the fifth corner turns left (270). The first wall runs down the screen, so everything turns −90°.
    const l = [{ x: 0, y: 0 }, { x: 0, y: 6000 }, { x: -4000, y: 6000 }, { x: -4000, y: 3000 }, { x: -2000, y: 3000 }, { x: -2000, y: 0 }]
    const traced = wallsFromCorners(l, true, { ...NEW_PICTURE, mmPerPx: 10 })!
    expect(traced.walls.map((w) => w.cornerDegrees)).toEqual([90, 90, 90, 270, 90, 90])
    expect(traced.picture.angleDegrees).toBe(-90)
    const corner = toPlan(traced.picture, toPixel({ ...NEW_PICTURE, mmPerPx: 10 }, { x: 0, y: 6000 }))
    expect([Math.round(corner.x), Math.round(corner.y)]).toEqual([6000, 0])
  })

  it('lays a new picture over the walls already drawn', () => {
    const pic = fitToRoom({ minX: 0, minY: 0, maxX: 18760, maxY: 6650 }, 3000, 1500)
    const centre = toPlan(pic, { x: 1500, y: 750 })
    expect([Math.round(centre.x), Math.round(centre.y)]).toEqual([9380, 3325])
    expect(Math.round(pic.mmPerPx * 3000)).toBe(18760)
  })

  it('turns a sideways photo a quarter turn about its middle', () => {
    const pic = turned({ ...NEW_PICTURE, mmPerPx: 10 }, 960, 1280)
    expect(pic.angleDegrees).toBe(90)
    const middle = toPlan(pic, { x: 480, y: 640 })
    expect([Math.round(middle.x), Math.round(middle.y)]).toEqual([4800, 6400])
  })

  it('reads feet and inches as drawings write them', () => {
    expect(feetInchesToMm(`15'-1"`)).toBe(4597)
    expect(feetInchesToMm(`11' 11"`)).toBe(3632)
    expect(feetInchesToMm(`9'`)).toBe(2743)
    expect(feetInchesToMm('15ft 1in')).toBe(4597)
    expect(feetInchesToMm('4597')).toBeNull()
  })

  it('an open trace ends with a square corner; too few taps make nothing', () => {
    expect(wallsFromCorners([{ x: 0, y: 0 }, { x: 3000, y: 0 }], false, NEW_PICTURE)!.walls).toEqual([{ lengthMm: 3000, cornerDegrees: 90 }])
    expect(wallsFromCorners([{ x: 0, y: 0 }], false, NEW_PICTURE)).toBeNull()
    expect(wallsFromCorners([{ x: 0, y: 0 }, { x: 10, y: 0 }], true, NEW_PICTURE)).toBeNull()
  })
})
