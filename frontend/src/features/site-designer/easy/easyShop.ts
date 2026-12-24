// Task F.53 (owner, 24 Dec 2026: "even a kid can design"): a finished shop from a few picture taps. Walls, showcases that reach
// from corner to corner, counters with room to walk round them, and props, by the same rules as the editor's own buttons. What does
// not fit is made narrower or left out: nothing here is ever refused. Plain functions so they can be tested.
import type { DesignProp } from '../../design-library/designLibraryApi'
import { outward, tracePlan, type Point } from '../plan/plan'
import { hasEntrance, roomWalls, type RoomTemplate, type RoomWall } from '../plan/rooms'
import { codeLetter, freeSpot, freeStretches, isCounter, nextCode, wallBlocks, type Block } from '../plan/units'
import { fillEmptyLevels } from '../props/fillLevels'
import type { Placement, UnitPath } from '../props/props'
import { fromValues, unitFromValues, type Library } from '../scene/look'
import { newUnit, type SiteDesignValues, type UnitValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { stickOuts } from '../stickOut'

/** 'Mine' = the walls already drawn. */
export type EasyRoom = RoomTemplate | 'Mine'
export const DOORS = ['Left', 'Middle', 'Right'] as const
export type Door = (typeof DOORS)[number]
export type EasyProps = 'None' | 'Same' | 'Mixed'

export interface EasyChoice {
  room: EasyRoom
  widthMm: number
  depthMm: number
  door: Door
  /** The unit type along the walls; null = bare walls. */
  wallTypeId: number | null
  counterTypeId: number | null
  counters: number
  props: EasyProps
}

export const MAX_COUNTERS = 4
/** Between units, as Fill wall starts (the CMR sheet). */
const PILLAR_MM = 42
/** A unit is made at most this much wider than its type; more, and one more unit goes in. */
const STRETCH = 1.1
/** Narrower than this is no unit (as Fill wall). */
export const MIN_UNIT_MM = 300
/** Kept free inside every door, and round every counter (people pass each other). */
const DOORWAY_MM = 900
const AISLES_MM = [900, 700]
/** The door this far from a corner, so showcases along the next wall do not stand in it. */
const DOOR_FROM_CORNER_MM = 700
const ENTRANCE_MM = 1200
/** Counters are looked for this far apart: coarse, because every tap on a picture waits for it. */
const SEARCH_MM = 250

/** The walls of a room by its picture, with the entrance on the left, middle or right as seen from the street. */
export function easyRoom(room: RoomTemplate, widthMm: number, depthMm: number, door: Door): RoomWall[] {
  const walls = roomWalls(room, widthMm, depthMm, ENTRANCE_MM)
  // An L and a U have no door of their own: it goes on the wall in the middle of the picture's front.
  const front = walls.find((w) => w.entrance) ?? (hasEntrance(room) ? undefined : walls[4])
  if (!front) return walls
  const width = Math.min(ENTRANCE_MM, front.lengthMm)
  const free = front.lengthMm - width
  const side = Math.min(DOOR_FROM_CORNER_MM, Math.floor(free / 2))
  // Mm go from the wall's left end seen from inside, which is its right end from the street.
  front.entrance = { fromLeftMm: door === 'Left' ? free - side : door === 'Right' ? side : Math.floor(free / 2), widthMm: width }
  return walls
}

/** Units that fill each free stretch from end to end: all as wide as each other, near `widthMm`, in whole 10 mm. */
export function fillEven(lengthMm: number, blocked: Block[], widthMm: number, pillarMm = PILLAR_MM): (Block & { pillarAfterMm: number })[] {
  return freeStretches(lengthMm, blocked).flatMap(({ start, end }) => {
    const n = Math.max(1, Math.ceil((end - start + pillarMm) / (widthMm * STRETCH + pillarMm)))
    const width = Math.floor((end - start - (n - 1) * pillarMm) / n / 10) * 10
    if (width < Math.min(MIN_UNIT_MM, widthMm)) return []
    return Array.from({ length: n }, (_, k) => ({ fromLeftMm: start + k * (width + pillarMm), widthMm: width, pillarAfterMm: k < n - 1 ? pillarMm : 0 }))
  })
}

type Free = Parameters<typeof freeSpot>[1][number]

/** The floor inside each door, as things nothing may stand on. */
function doorways(shop: ReturnType<typeof fromValues>): Free[] {
  const { points } = tracePlan(shop.walls)
  return shop.walls.flatMap((w, i) => {
    const [a, b] = [points[i]!, points[i + 1]!]
    const [out, len] = [outward(a, b), Math.hypot(b.x - a.x, b.y - a.y) || 1]
    const at = (mm: number): Point => ({ x: a.x + ((b.x - a.x) * mm) / len - (out.x * DOORWAY_MM) / 2, y: a.y + ((b.y - a.y) * mm) / len - (out.y * DOORWAY_MM) / 2 })
    return w.openings.filter((o) => o.type === 'Door' || o.type === 'Entrance' || o.type === 'Gap').map((o) => {
      const middle = at(o.fromLeftMm + o.widthMm / 2)
      return { xMm: middle.x, yMm: middle.y, widthMm: o.widthMm, depthMm: DOORWAY_MM, rotationDegrees: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI }
    })
  })
}

/** Up to `n` counters as one tidy block as near the middle as it goes, with an aisle all round; narrower before tighter, then fewer. */
function placeCounters(shop: ReturnType<typeof fromValues>, n: number, unitOf: (place: Partial<UnitValues>) => UnitValues): UnitValues[] {
  const { points, bounds } = tracePlan(shop.walls)
  if (points.length < 4) return []
  const middle = { xMm: Math.round((bounds.minX + bounds.maxX) / 2), yMm: Math.round((bounds.minY + bounds.maxY) / 2) }
  const room = [bounds.maxX - bounds.minX, bounds.maxY - bounds.minY].sort((a, b) => a - b) as [number, number]
  const one = unitOf({})
  const plain = one.topShape === 'Flat' // only a straight counter can be cut shorter
  const widths = [one.widthMm, ...(plain ? [1500, 1200, 1000].filter((w) => w < one.widthMm) : [])]
  for (let count = n; count > 0; count--) {
    for (const aisle of AISLES_MM) {
      for (const width of widths) {
        for (const across of new Set([Math.min(2, count), 1, count])) {
          const down = Math.ceil(count / across)
          const [stepX, stepY] = [width + aisle, one.depthMm + aisle]
          const block = { ...middle, rotationDegrees: 0, widthMm: across * stepX + aisle, depthMm: down * stepY + aisle }
          if (Math.min(block.widthMm, block.depthMm) > room[0] || Math.max(block.widthMm, block.depthMm) > room[1]) continue
          const spot = freeSpot(shop.walls, [], block, [], SEARCH_MM) // its aisle keeps the doors free too
          if (!spot) continue
          const r = (spot.rotationDegrees * Math.PI) / 180
          return Array.from({ length: count }, (_, k) => {
            const inRow = Math.floor(k / across) < down - 1 ? across : count - across * (down - 1)
            const [x, y] = [((k % across) - (inRow - 1) / 2) * stepX, (Math.floor(k / across) - (down - 1) / 2) * stepY]
            return { ...unitOf({}), widthMm: width, xMm: Math.round(spot.xMm + x * Math.cos(r) - y * Math.sin(r)), yMm: Math.round(spot.yMm + x * Math.sin(r) + y * Math.cos(r)), rotationDegrees: spot.rotationDegrees }
          })
        }
      }
    }
  }
  return []
}

/**
 * The whole shop. `drawWalls` turns a picked room into the form's walls; a 'Mine' room keeps its walls (openings, finishes) and
 * loses its units. Everything else of the design (colours, floor, notes) stays.
 */
export function easyShop(values: SiteDesignValues, choice: EasyChoice, drawWalls: (room: RoomWall[]) => SiteDesignValues['walls'], unitTypes: UnitTypeOption[],
  library: Pick<Library, 'props' | 'colours' | 'themes' | 'backdrops'>, propTypes: { id: number; name: string }[]): SiteDesignValues {
  const now: SiteDesignValues = {
    ...values,
    walls: choice.room === 'Mine' ? values.walls.map((w) => ({ ...w, units: [] })) : drawWalls(easyRoom(choice.room, choice.widthMm, choice.depthMm, choice.door)),
    freeUnits: [],
  }
  const codes: string[] = []
  const make = (type: UnitTypeOption, place: Partial<UnitValues>) => {
    const code = nextCode(codeLetter(type.name), codes)
    codes.push(code)
    return newUnit(type, code, place)
  }
  const problems = (v: SiteDesignValues) => stickOuts(fromValues(v), unitTypes, library.props)
  const doors = doorways(fromValues(now))

  const wallType = unitTypes.find((t) => t.id === choice.wallTypeId)
  if (wallType) {
    const scene = unitFromValues(newUnit(wallType, ''))
    for (const [i, w] of now.walls.entries()) {
      if (w.openings.some((o) => o.type === 'Entrance')) continue // the shop front stays open
      const shop = fromValues(now)
      const blocked = [...shop.walls[i]!.openings, ...wallBlocks(shop.walls, i, doors, scene)]
      const units = fillEven(shop.walls[i]!.lengthMm, blocked, wallType.widthMm).map((place) => make(wallType, place))
      w.units = units
      // An odd room (a low wall, a sharp corner): only what stands there without a problem.
      if (problems(now).length) {
        w.units = []
        for (const u of units) {
          w.units = [...w.units, u]
          if (problems(now).length) w.units = w.units.slice(0, -1)
        }
      }
    }
  }

  const counterType = unitTypes.find((t) => t.id === choice.counterTypeId)
  if (counterType && choice.counters > 0) {
    const shop = fromValues(now)
    const counters = placeCounters(shop, choice.counters, (place) => newUnit(counterType, '', { xMm: 0, yMm: 0, ...place }))
    now.freeUnits = counters.map((u) => ({ ...u, code: make(counterType, {}).code }))
    if (problems(now).length) now.freeUnits = []
  }

  if (choice.props !== 'None') addProps(now, choice.props === 'Mixed', unitTypes, library, propTypes)
  return now
}

/** Mixed: this many looks of a unit, one after the other along the walls. */
const LOOKS = 3

/** Props on every level. Units of one type and width get the same props, so each kind is worked out once: quick on a tablet. */
function addProps(v: SiteDesignValues, mixed: boolean, unitTypes: UnitTypeOption[], library: Pick<Library, 'props' | 'colours' | 'themes' | 'backdrops'>, propTypes: { id: number; name: string }[]) {
  const known = new Map<string, Placement[]>()
  const used = new Map<string, Set<number>>() // the props of the looks before, per kind of unit
  const fill = (unit: UnitValues, wall: boolean, look: number): Placement[] => {
    const kind = `${unit.unitTypeId}:${unit.widthMm}`
    const key = `${kind}:${look}`
    const before = known.get(key)
    if (before) return before
    const alone: SiteDesignValues = wall
      ? { ...v, walls: [{ ...v.walls[0]!, lengthMm: unit.widthMm, heightMm: 20_000, openings: [], units: [{ ...unit, fromLeftMm: 0 }] }], freeUnits: [] }
      : { ...v, walls: [], freeUnits: [unit] }
    const path: UnitPath = wall ? 'walls.0.units.0' : 'freeUnits.0'
    const run = (props: DesignProp[]) => {
      const { values, leftEmpty } = fillEmptyLevels(alone, [path], unitTypes, { ...library, props }, propTypes, (x) => stickOuts(fromValues(x), unitTypes, library.props))
      return { placements: (wall ? values.walls[0]!.units[0]! : values.freeUnits[0]!).placements as Placement[], empty: leftEmpty.length }
    }
    const seen = used.get(kind) ?? new Set<number>()
    const all = run(library.props)
    // Another look: without the props of the looks before, unless a level would then stay empty.
    const other = seen.size ? run(library.props.filter((p) => !seen.has(p.id))) : all
    const best = other.empty > all.empty ? all : other
    best.placements.forEach((p) => seen.add(p.propId))
    used.set(kind, seen)
    known.set(key, best.placements)
    return best.placements
  }
  let k = 0
  for (const w of v.walls) w.units = w.units.map((u) => ({ ...u, placements: structuredClone(fill(u, true, mixed ? k++ % LOOKS : 0)) as UnitValues['placements'] }))
  v.freeUnits = v.freeUnits.map((u, j) => ({ ...u, placements: structuredClone(fill(u, false, mixed ? j % LOOKS : 0)) as UnitValues['placements'] }))
}

/** The type picked for you: the plain wall showcase, else the first that stands on the floor; the first counter. */
export const startWallType = (types: UnitTypeOption[]) => types.find((t) => /showcase/i.test(t.name)) ?? types.find((t) => t.fromFloorMm === null) ?? types[0]
export const startCounterType = (types: UnitTypeOption[]) => types.find(isCounter)
