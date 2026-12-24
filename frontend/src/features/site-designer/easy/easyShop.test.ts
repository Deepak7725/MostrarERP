import { describe, expect, it } from 'vitest'
import { ROOM_TEMPLATES, READY_SIZES, type RoomWall } from '../plan/rooms'
import { freeUnitParts, shapesOverlap } from '../plan/units'
import { tracePlan } from '../plan/plan'
import { fromValues, type Library } from '../scene/look'
import { newOpening, newWall, siteDesignSchema, toValues, type SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { stickOuts } from '../stickOut'
import { DOORS, easyRoom, easyShop, fillEven, type EasyChoice, type EasyProps } from './easyShop'

// Task F.53: whatever is tapped gives a shop that can be saved: nothing sticks out, nothing overlaps, no door is blocked.

const type = (id: number, name: string, more: Partial<UnitTypeOption> = {}) => ({
  id, name, widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 700, glassHeightMm: 1400, shelfHeights: [400, 800], planColour: '#888888', isActive: true, glass: 'Front', fromFloorMm: null, ...more,
}) as UnitTypeOption
const types = [
  type(1, 'Wall showcase'),
  type(2, 'Dikko board', { shelfHeights: [150, 500, 850], railGapMm: 50 }),
  type(3, 'Counter', { widthMm: 2000, heightMm: 1050, depthMm: 500, baseHeightMm: 700, glassHeightMm: 350, shelfHeights: [], glass: 'Box' }),
  type(4, 'Niche case', { widthMm: 1200, heightMm: 1200, depthMm: 450, baseHeightMm: 0, glassHeightMm: 1200, shelfHeights: [], fromFloorMm: 900, nichesAcross: 2, nichesDown: 2 }),
  type(5, 'Round counter', { widthMm: 1200, heightMm: 1050, depthMm: 1200, glassHeightMm: 350, shelfHeights: [], glass: 'Box', shape: 'Circle' }),
]
const prop = (id: number, propTypeId: number, l: number, w: number, h: number) => ({ id, propTypeId, isActive: true, lengthMm: l, widthMm: w, heightMm: h, productName: `P${id}`, variantLabel: '', defaultPerUnit: null })
const library = { colours: [], themes: [], backdrops: [], props: [prop(1, 44, 120, 100, 230), prop(2, 44, 140, 110, 270), prop(3, 44, 161, 117, 331), prop(4, 45, 73, 41, 162), prop(5, 50, 46, 46, 46)] } as unknown as Library
const propTypes = [{ id: 44, name: 'Necklace' }, { id: 45, name: 'Earring' }, { id: 50, name: 'Ring' }]
const empty = () => toValues(null, null)
const drawWalls = (heightMm = 3000) => (room: RoomWall[]) => room.map((r, k) => ({
  ...newWall(k, undefined), name: r.name, lengthMm: r.lengthMm, heightMm, cornerDegrees: r.cornerDegrees,
  openings: r.entrance ? [{ ...newOpening(), type: 'Entrance' as const, name: 'Entrance', ...r.entrance }] : [],
})) as SiteDesignValues['walls']
const choice = (more: Partial<EasyChoice> = {}): EasyChoice => ({ room: 'ShopFront', widthMm: 5000, depthMm: 4000, door: 'Middle', wallTypeId: 1, counterTypeId: 3, counters: 1, props: 'Mixed', ...more })
const make = (c: Partial<EasyChoice> = {}, from = empty()) => easyShop(from, choice(c), drawWalls(), types, library, propTypes)
const problems = (v: SiteDesignValues) => stickOuts(fromValues(v), types, library.props)
const unitsOf = (v: SiteDesignValues) => v.walls.flatMap((w) => w.units)

/** Nothing stands in the 700 mm behind an entrance. */
function doorsFree(v: SiteDesignValues) {
  const shop = fromValues(v)
  const { points } = tracePlan(shop.walls)
  return shop.walls.every((w, i) => w.openings.every((o) => {
    const [a, b] = [points[i]!, points[i + 1]!]
    const [dx, dy] = [(b.x - a.x) / w.lengthMm, (b.y - a.y) / w.lengthMm]
    const at = (mm: number, into: number) => ({ x: a.x + dx * mm - dy * into, y: a.y + dy * mm + dx * into })
    const zone = [at(o.fromLeftMm, 5), at(o.fromLeftMm + o.widthMm, 5), at(o.fromLeftMm + o.widthMm, 650), at(o.fromLeftMm, 650)]
    return shop.freeUnits.every((u) => freeUnitParts(u).every((p) => !shapesOverlap(p, zone)))
      && shop.walls.every((x, j) => x.units.every((u) => {
        const [c, d] = [points[j]!, points[j + 1]!]
        const [ex, ey] = [(d.x - c.x) / x.lengthMm, (d.y - c.y) / x.lengthMm]
        const p = (mm: number, into: number) => ({ x: c.x + ex * mm - ey * into, y: c.y + ey * mm + ex * into })
        return !shapesOverlap([p(u.fromLeftMm, 0), p(u.fromLeftMm + u.widthMm, 0), p(u.fromLeftMm + u.widthMm, u.depthMm), p(u.fromLeftMm, u.depthMm)], zone)
      }))
  }))
}

describe('Make my shop', () => {
  it('fills a stretch from end to end with equal units, near the wanted width', () => {
    const row = fillEven(4500, [{ fromLeftMm: 0, widthMm: 600 }], 1490)
    expect(row.map((u) => [u.fromLeftMm, u.widthMm, u.pillarAfterMm])).toEqual([[600, 1270, 42], [1912, 1270, 42], [3224, 1270, 0]])
    expect(fillEven(1500, [], 1490)).toEqual([{ fromLeftMm: 0, widthMm: 1500, pillarAfterMm: 0 }])
    expect(fillEven(1446, [], 1490)[0]!.widthMm).toBe(1440) // "No room" before
    expect(fillEven(250, [], 1490)).toEqual([])
  })

  it('a finished shop from the first tap: showcases on the closed walls, a counter, props on every level, and it can be saved', () => {
    const v = make()
    expect(problems(v)).toEqual([])
    expect(v.walls.map((w) => w.units.length > 0)).toEqual([true, true, false, true]) // the front stays open
    expect(v.freeUnits).toHaveLength(1)
    expect([...unitsOf(v), ...v.freeUnits].every((u) => u.placements.length > 0)).toBe(true)
    expect(new Set([...unitsOf(v), ...v.freeUnits].map((u) => u.code)).size).toBe(unitsOf(v).length + 1)
    expect(siteDesignSchema.safeParse(v).success).toBe(true)
  })

  it('every shape, size, door, kind of unit and count of counters gives a shop without a single problem', () => {
    for (const room of ROOM_TEMPLATES) {
      for (const [widthMm, depthMm] of [...READY_SIZES[room], [1500, 1500], [2300, 7100]] as [number, number][]) {
        for (const door of DOORS) {
          for (const wallTypeId of [1, 2, 4]) {
            const counters = DOORS.indexOf(door) + wallTypeId - 1
            const what = { room, widthMm, depthMm, door, wallTypeId, counters, counterTypeId: wallTypeId === 4 ? 5 : 3, props: 'Same' as EasyProps }
            const v = make(what)
            expect(problems(v), JSON.stringify(what)).toEqual([])
            expect(doorsFree(v), JSON.stringify(what)).toBe(true)
          }
        }
      }
    }
  }, 60_000)

  it('the door goes left, middle or right as seen from the street', () => {
    const from = (door: 'Left' | 'Middle' | 'Right') => easyRoom('ShopFront', 5000, 4000, door).find((w) => w.entrance)!.entrance!.fromLeftMm
    expect([from('Left'), from('Middle'), from('Right')]).toEqual([3100, 1900, 700]) // mm run from the inside's left: the street's right
    expect(easyRoom('LShape', 6000, 5000, 'Middle').filter((w) => w.entrance)).toHaveLength(1)
  })

  it('counters keep room to walk, and are cut shorter in a small room before they are left out', () => {
    expect(make({ widthMm: 8000, depthMm: 5000, counters: 2 }).freeUnits).toHaveLength(2)
    const small = make({ widthMm: 4000, depthMm: 3500 }).freeUnits
    expect(small).toHaveLength(1)
    expect(small[0]!.widthMm).toBeLessThan(2000)
    expect(make({ widthMm: 2500, depthMm: 2500 }).freeUnits).toEqual([])
  })

  it('my own walls keep their doors, sizes and finishes; only units are new', () => {
    const mine = make({ props: 'None' })
    mine.walls[0]!.openings = [{ ...newOpening(), type: 'Door', fromLeftMm: 0, widthMm: 900 } as never]
    mine.walls[0]!.colourId = 7
    mine.walls[1]!.units = []
    const v = make({ room: 'Mine' }, mine)
    expect(v.walls[0]).toMatchObject({ lengthMm: 5000, colourId: 7, openings: [{ fromLeftMm: 0, widthMm: 900 }] })
    expect(v.walls[0]!.units[0]!.fromLeftMm).toBeGreaterThanOrEqual(900)
    expect([problems(v), doorsFree(v)]).toEqual([[], true])
    expect(mine.walls[1]!.units).toEqual([]) // the design itself is not touched
  })

  it('a wall too low for a showcase stays bare instead of refusing', () => {
    const v = easyShop(empty(), choice(), drawWalls(2000), types, library, propTypes)
    expect([problems(v), unitsOf(v)]).toEqual([[], []])
  })

  it('Mixed shows other props from unit to unit, One kind the same ones, Empty none', () => {
    const kinds = (props: EasyProps) => new Set(unitsOf(make({ props, widthMm: 8000 })).map((u) => u.placements.map((p) => p.propId).join()))
    expect(kinds('Mixed').size).toBeGreaterThan(kinds('Same').size)
    expect([...kinds('None')]).toEqual([''])
  })
})
