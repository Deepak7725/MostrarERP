import { describe, expect, it } from 'vitest'
import { tracePlan } from './plan'
import { READY_SIZES, ROOM_TEMPLATES, roomWalls } from './rooms'

describe('roomWalls (task E.4)', () => {
  it('every template closes, at every ready size and at odd sizes', () => {
    for (const t of ROOM_TEMPLATES) {
      for (const [w, d] of [...READY_SIZES[t], [5001, 3333] as [number, number]]) {
        const plan = tracePlan(roomWalls(t, w, d))
        expect(plan.closes, `${t} ${w}×${d}`).toBe(true)
        expect(plan.bounds.maxX - plan.bounds.minX).toBe(w)
        expect(plan.bounds.maxY - plan.bounds.minY).toBe(d)
      }
    }
  })

  it('a shop front has a centred entrance on the front (bottom) wall', () => {
    const walls = roomWalls('ShopFront', 5000, 4000, 1200)
    expect(walls.map((w) => w.name)).toEqual(['Back', 'Right', 'Front', 'Left'])
    expect(walls[2]!.entrance).toEqual({ fromLeftMm: 1900, widthMm: 1200 })
    expect(walls.filter((w) => w.entrance)).toHaveLength(1)
    expect(roomWalls('Rectangle', 5000, 4000).some((w) => w.entrance)).toBe(false)
  })

  it('L and U shapes turn into the room at the cut-out', () => {
    expect(roomWalls('LShape', 8000, 6000).map((w) => [w.lengthMm, w.cornerDegrees])).toEqual([
      [8000, 90], [3000, 90], [4000, 270], [3000, 90], [4000, 90], [6000, 90],
    ])
    expect(roomWalls('UShape', 9000, 6000).filter((w) => w.cornerDegrees === 270)).toHaveLength(2)
  })

  it('a corridor puts the entrance on the short front end, never wider than the wall', () => {
    const walls = roomWalls('Corridor', 8000, 1000, 1500)
    expect(walls[3]).toMatchObject({ name: 'Front', lengthMm: 1000, entrance: { fromLeftMm: 0, widthMm: 1000 } })
  })

  it('no walls for an empty size', () => {
    expect(roomWalls('Rectangle', 0, 3000)).toEqual([])
  })
})
