import type { GlassStyle } from '../../design-library/designLibraryApi'
import { arrange, levelLabel, maxFit, unitLevels, type Level, type Placement } from '../props/props'
import type { SceneUnitShape } from './geometry'

// Task E.9 (owner, 18 Dec 2026, shop-visit points 7 and 12): trays (ring box, earring tray…) on a unit's deck or a shelf.
// A group of identical trays is laid out like Auto props of the tray's size (props.ts arrange: a grid, front row first), so
// "as many as fit" is maxFit. Same rules as the server's ShopTray and ShopDesignService.SyncTrays.

export const PAD_TYPES = ['RingSlot', 'EarringPad', 'PendantPad'] as const
export type PadType = (typeof PAD_TYPES)[number]
export const PAD_NAMES: Record<PadType, string> = { RingSlot: 'Ring slots', EarringPad: 'Earring pads', PendantPad: 'Pendant pads' }

export const [MAX_TRAY_GROUPS, MAX_TRAYS, MIN_TRAY_MM, MAX_TRAY_MM, MIN_TRAY_HEIGHT_MM, MAX_TRAY_HEIGHT_MM, MAX_PADS] = [20, 50, 50, 1500, 10, 200, 12]

/** count identical trays on the deck (shelf 0) or shelf n. */
export interface SceneTray {
  shelf: number
  count: number
  padType: PadType
  widthMm: number
  depthMm: number
  heightMm: number
  rows: number
  columns: number
  hasLid: boolean
  /** Tray colour (palette, Board); blank = the theme's board colour. */
  colourId: number | null
  /** Pad colour (palette, Prop); blank = the theme's prop body colour. */
  padColourId: number | null
  /** The Design library tray type it came from (names the quotation line) and its price, ₹ per tray with its pads. */
  trayTypeId?: number | null
  rate?: number
}

type TrayUnit = Pick<SceneUnitShape, 'deckStyle' | 'topShape' | 'boardCount' | 'nichesAcross' | 'nichesDown' | 'railGapMm'> & { bases?: unknown[]; placements?: Placement[] }

const where = (shelf: number) => (shelf > 0 ? `Shelf ${shelf}` : 'The deck')

/** Why this unit cannot hold trays on that level (null = it can); ShopDesignService.SyncTrays. */
export function trayNotAllowed(u: TrayUnit, shelf: number): string | null {
  if ((u.nichesAcross ?? 1) * (u.nichesDown ?? 1) > 1) return 'A niche panel cannot hold trays.'
  if (shelf === 0) {
    if ((u.deckStyle ?? 'Flat') !== 'Flat') return 'Trays need a flat deck.'
    if (u.topShape === 'LShape') return 'An L counter cannot hold trays.'
    if (u.boardCount > 0) return 'A deck holds boards or trays, not both: set the boards to 0.'
    if ((u.bases?.length ?? 0) > 0) return 'The deck holds trays or bases, not both.'
  } else if ((u.railGapMm ?? 0) > 0) return "A Dikko board's rows cannot hold trays."
  if ((u.placements ?? []).some((p) => p.shelf === shelf && p.board === 0 && !p.onBase)) return `${where(shelf)} holds trays: move the props to another level.`
  return null
}

/** The levels trays may use: the deck and the shelves (not boards, not base tops, not a Dikko board's rows). */
export const trayLevels = (u: SceneUnitShape, glass: GlassStyle): Level[] => unitLevels(u, glass).filter((l) => l.board === 0 && !l.hang)

/** A tray as a prop for arrange / maxFit: an open lid stands up at the back, so it needs the tray's depth above it. */
const asProp = (t: Pick<SceneTray, 'widthMm' | 'depthMm' | 'heightMm' | 'hasLid'>) =>
  ({ lengthMm: t.widthMm, widthMm: t.depthMm, heightMm: t.heightMm + (t.hasLid ? t.depthMm : 0) })

/** How many of these trays fit on that level ("as many as fit"); 0 when the level is gone or too low. */
export function trayFill(u: SceneUnitShape, glass: GlassStyle, t: Pick<SceneTray, 'shelf' | 'widthMm' | 'depthMm' | 'heightMm' | 'hasLid'>): number {
  const level = trayLevels(u, glass).find((l) => l.shelf === t.shelf)
  return level ? maxFit(level, asProp(t)) : 0
}

/** Where each tray of a group stands: centre x, z (unit frame) and the level's y (mm from the floor, lift included). */
export function trayPlaces(u: SceneUnitShape, glass: GlassStyle, t: SceneTray): { x: number; z: number; y: number }[] {
  const level = trayLevels(u, glass).find((l) => l.shelf === t.shelf)
  return level ? arrange(level, asProp(t), t.count).map((q) => ({ ...q, y: level.y })) : []
}

/** Warnings for a unit's trays: not allowed there, the level is gone, too tall, or more than fit. */
export function trayWarnings(u: SceneUnitShape & TrayUnit, glass: GlassStyle, trays: SceneTray[]): string[] {
  const levels = trayLevels(u, glass)
  return trays.flatMap((t, i) => {
    const name = `Trays ${i + 1}`
    const why = trayNotAllowed(u, t.shelf)
    if (why) return [`${name}: ${why}`]
    const level = levels.find((l) => l.shelf === t.shelf)
    if (!level) return [`${name}: ${levelLabel({ shelf: t.shelf, board: 0 })} is not on this unit any more.`]
    const tall = asProp(t).heightMm
    if (tall > level.clear) return [`${name}: too tall for ${level.label}: ${tall} mm${t.hasLid ? ' with the lid open' : ''}, room for ${Math.floor(level.clear)} mm.`]
    const most = maxFit(level, asProp(t))
    return t.count > most ? [`${name}: does not fit: ${t.count} on ${level.label}, room for ${most}.`] : []
  })
}

/** A box in mm: centre x, y, z (y up from the level), size w × h × d, tilted back by tilt radians. */
export interface TrayBox {
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  tilt?: number
}

const [WALL, FLOOR, LID] = [10, 6, 8]

/**
 * One tray drawn from boxes, centred on 0, 0 with its bottom at 0: the body (floor, four rims and an open lid standing up
 * at the back) and the pads, rows from the back, columns left to right. Ring slots are two rolls with a slit between;
 * earring pads lean back a little; pendant pads lie flat.
 */
export function trayBoxes(t: Pick<SceneTray, 'padType' | 'widthMm' | 'depthMm' | 'heightMm' | 'rows' | 'columns' | 'hasLid'>): { body: TrayBox[]; pads: TrayBox[] } {
  const [W, D, H] = [t.widthMm, t.depthMm, t.heightMm]
  const body: TrayBox[] = [
    { x: 0, y: FLOOR / 2, z: 0, w: W, h: FLOOR, d: D },
    { x: 0, y: H / 2, z: -(D - WALL) / 2, w: W, h: H, d: WALL },
    { x: 0, y: H / 2, z: (D - WALL) / 2, w: W, h: H, d: WALL },
    { x: -(W - WALL) / 2, y: H / 2, z: 0, w: WALL, h: H, d: D - 2 * WALL },
    { x: (W - WALL) / 2, y: H / 2, z: 0, w: WALL, h: H, d: D - 2 * WALL },
  ]
  if (t.hasLid) body.push({ x: 0, y: H + D / 2, z: -D / 2 - LID / 2, w: W, h: D, d: LID })
  const [cw, cd] = [(W - 2 * WALL) / t.columns, (D - 2 * WALL) / t.rows]
  const room = Math.max(4, H - FLOOR - 2)
  const pads: TrayBox[] = []
  for (let r = 0; r < t.rows; r++) for (let c = 0; c < t.columns; c++) {
    const [x, z] = [-W / 2 + WALL + (c + 0.5) * cw, -D / 2 + WALL + (r + 0.5) * cd]
    if (t.padType === 'RingSlot') {
      // Two rolls side by side with a 3 mm slit, filling the cell.
      const half = (cw * 0.9 - 3) / 2
      for (const side of [-1, 1]) pads.push({ x: x + side * (half / 2 + 1.5), y: FLOOR + room * 0.4, z, w: half, h: room * 0.8, d: cd * 0.9 })
    } else {
      const lean = t.padType === 'EarringPad'
      const h = Math.min(room, 12)
      pads.push({ x, y: FLOOR + h / 2 + (lean ? cd * 0.1 : 0), z, w: cw * 0.85, h, d: cd * (lean ? 0.75 : 0.85), tilt: lean ? 0.25 : 0 })
    }
  }
  return { body, pads }
}

/** Trays counted by kind (type, size, pads, lid, colours, price), most first, the way the quotation groups them. */
export function countTrays<T extends SceneTray>(trays: T[]): { tray: T; count: number }[] {
  const groups = new Map<string, { tray: T; count: number }>()
  for (const t of trays) {
    const key = [t.trayTypeId ?? '', t.padType, t.widthMm, t.depthMm, t.heightMm, t.rows, t.columns, t.hasLid, t.colourId ?? '', t.padColourId ?? '', t.rate ?? 0].join('|')
    const g = groups.get(key)
    if (g) g.count += t.count
    else groups.set(key, { tray: t, count: t.count })
  }
  return [...groups.values()].sort((a, b) => b.count - a.count)
}

/** "4 × 5 ring slots" */
export const padText = (t: Pick<SceneTray, 'rows' | 'columns' | 'padType'>) => `${t.rows} × ${t.columns} ${PAD_NAMES[t.padType].toLowerCase()}`
