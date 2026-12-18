// Task E.4: start a room in one step. A template turns a width and a depth into walls in order round the room,
// clockwise from the top-left corner as plan.ts draws them (corner = the angle inside the room: 90 normal, 270 sticks in).

export const ROOM_TEMPLATES = ['Rectangle', 'ShopFront', 'Corridor', 'LShape', 'UShape'] as const
export type RoomTemplate = (typeof ROOM_TEMPLATES)[number]

export const ROOM_LABELS: Record<RoomTemplate, string> = {
  Rectangle: 'Rectangle',
  ShopFront: 'Shop front',
  Corridor: 'Corridor',
  LShape: 'L-shape',
  UShape: 'U-shape',
}

/** Ready sizes (width × depth, mm) offered per template; any size can be typed. */
/** Task F.8: a template room is at least this wide and deep (a 300 mm shop drew 150 mm walls). */
export const MIN_ROOM_MM = 1500

export const READY_SIZES: Record<RoomTemplate, [number, number][]> = {
  Rectangle: [[3000, 3000], [4000, 3000], [5000, 4000], [6000, 4000], [8000, 5000]],
  ShopFront: [[3000, 3000], [4000, 3000], [5000, 4000], [6000, 4000], [8000, 5000]],
  Corridor: [[6000, 2500], [8000, 3000], [10000, 3000]],
  LShape: [[6000, 5000], [8000, 6000], [10000, 8000]],
  UShape: [[6000, 5000], [8000, 6000], [10000, 8000]],
}

/** Templates that put an Entrance on the front wall (centred, full height). */
export const hasEntrance = (t: RoomTemplate) => t === 'ShopFront' || t === 'Corridor'

export const DEFAULT_ENTRANCE_MM = 1200
export const DEFAULT_ROOM_HEIGHT_MM = 3000

export interface RoomWall {
  name: string
  lengthMm: number
  cornerDegrees: number
  /** The centred entrance, when the template has one on this wall. */
  entrance: { fromLeftMm: number; widthMm: number } | null
}

const wall = (name: string, lengthMm: number, cornerDegrees = 90): RoomWall => ({ name, lengthMm, cornerDegrees, entrance: null })

/**
 * The walls of a template room. L: the bottom-right quarter is cut out (half the width × half the depth).
 * U: the middle third of the front is cut in half the depth. Returns [] for sizes that cannot make the room.
 */
export function roomWalls(template: RoomTemplate, widthMm: number, depthMm: number, entranceMm = DEFAULT_ENTRANCE_MM): RoomWall[] {
  const w = Math.round(widthMm)
  const d = Math.round(depthMm)
  if (!(w >= 2) || !(d >= 2)) return []
  const halfW = Math.round(w / 2)
  const halfD = Math.round(d / 2)
  switch (template) {
    case 'LShape':
      return [wall('A', w), wall('B', halfD), wall('C', w - halfW, 270), wall('D', d - halfD), wall('E', halfW), wall('F', d)]
    case 'UShape': {
      const third = Math.round(w / 3)
      if (!(third >= 1)) return []
      return [wall('A', w), wall('B', d), wall('C', third), wall('D', halfD, 270), wall('E', w - 2 * third, 270), wall('F', halfD), wall('G', third), wall('H', d)]
    }
    case 'Corridor': {
      // Long sides first; the entrance is on the short front end (the last wall).
      const walls = [wall('Left side', w), wall('Back', d), wall('Right side', w), wall('Front', d)]
      walls[3]!.entrance = centred(d, entranceMm)
      return walls
    }
    default: {
      // The front is the bottom wall on the plan, as shop drawings usually show it.
      const walls = [wall('Back', w), wall('Right', d), wall('Front', w), wall('Left', d)]
      if (template === 'ShopFront') walls[2]!.entrance = centred(w, entranceMm)
      return walls
    }
  }
}

/** An entrance in the middle of the wall, never wider than the wall. */
function centred(lengthMm: number, entranceMm: number) {
  const width = Math.min(Math.max(1, Math.round(entranceMm)), lengthMm)
  return { fromLeftMm: Math.floor((lengthMm - width) / 2), widthMm: width }
}
