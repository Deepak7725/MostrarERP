import type { GlassStyle } from '../../design-library/designLibraryApi'
import { arrange, boxOf, GONE, levelKey, levelLabel, levelsOf, maxFit, onLevel, overhang, shiftPieces, type Box, type Level, type PiecePosition, type Place } from '../props/props'
import type { SceneBase } from './bases'
import { isWallType, type SceneUnitShape } from './geometry'

// Task E.9 (owner, 18 Dec 2026, shop-visit points 7 and 12): trays (ring box, earring tray…) on a unit's deck or a shelf.
// A group of identical trays is laid out like Auto props of the tray's size (props.ts arrange: a grid, front row first), so
// "as many as fit" is maxFit. Same rules as the server's ShopTray and ShopDesignService.SyncTrays.
// Shop visits 21 Dec 2026: trays share a level with props and bases (overlaps.ts checks nothing overlaps); a group may be
// packed from a From left, and a tray may stand on its front edge against the back panel, leaning back 15°. Owner, 21 Dec
// 2026 (after testing on Render): trays have no lid, and a group may lie flat on the top of a base or sub-base, like props.

export const PAD_TYPES = ['RingSlot', 'EarringPad', 'PendantPad'] as const
export type PadType = (typeof PAD_TYPES)[number]
export const PAD_NAMES: Record<PadType, string> = { RingSlot: 'Ring slots', EarringPad: 'Earring pads', PendantPad: 'Pendant pads' }

export const [MAX_TRAY_GROUPS, MAX_TRAYS, MIN_TRAY_MM, MAX_TRAY_MM, MIN_TRAY_HEIGHT_MM, MAX_TRAY_HEIGHT_MM, MAX_PADS] = [40, 50, 50, 1500, 10, 200, 12]

/** count identical trays on the deck (shelf 0), shelf n or the top of base onBase. */
export interface SceneTray {
  shelf: number
  count: number
  padType: PadType
  widthMm: number
  depthMm: number
  heightMm: number
  rows: number
  columns: number
  /** On the top of the unit's base or sub-base number n (shelf 0); 0 or blank = the deck or a shelf. */
  onBase?: number
  /** Tray colour (palette, Board); blank = the theme's board colour. */
  colourId: number | null
  /** Pad colour (palette, Prop); blank = the theme's prop body colour. */
  padColourId: number | null
  /** The Design library tray type it came from (names the quotation line) and its price, ₹ per tray with its pads. */
  trayTypeId?: number | null
  rate?: number
  /** Stands on its front edge against the back panel, leaning back (false = lies flat). */
  standing?: boolean
  /** mm from the level's left end to the group's left edge (packed side by side); null = spread across the level. */
  fromLeftMm?: number | null
  /** Task F.14: mm from the level's front edge to the group's front edge (rows packed going back); null = the middle. Flat trays only. */
  fromFrontMm?: number | null
  /** Task K.3: each tray placed by hand, exactly `count` of them; null = laid out by From left and From front. Flat trays only. */
  positions?: PiecePosition[] | null
}

export const TRAY_LEAN_DEGREES = 15
export const FLAT_ON_BASE = 'Trays on a base lie flat: choose Flat.'
export const NEEDS_BACK_PANEL = 'Standing trays lean on a back panel: choose Flat on a counter.'

/** A standing tray's depth (front to back) and height, mm (DesignLayout.StandingSize). */
export function standingSize(depthMm: number, heightMm: number) {
  const t = (TRAY_LEAN_DEGREES * Math.PI) / 180
  return { depthMm: Math.round(heightMm * Math.cos(t) + depthMm * Math.sin(t)), heightMm: Math.round(depthMm * Math.cos(t) + heightMm * Math.sin(t)) }
}

type TrayUnit = Pick<SceneUnitShape, 'deckStyle' | 'railGapMm'>
type WithBases = SceneUnitShape & { bases?: SceneBase[] }

/** Why this unit cannot hold trays on that level (null = it can; a base's top always can); ShopDesignService.SyncTrays. */
export function trayNotAllowed(u: TrayUnit, shelf: number, onBase = 0): string | null {
  if (onBase) return null
  if (shelf === 0) return (u.deckStyle ?? 'Flat') !== 'Flat' ? 'Trays need a flat deck.' : null
  return (u.railGapMm ?? 0) > 0 ? "A Dikko board's rows cannot hold trays." : null
}

/** The levels trays may use: the deck, the shelves and the base tops (not boards, not a Dikko board's rows). */
export const trayLevels = (u: WithBases, glass: GlassStyle): Level[] => levelsOf(u, glass).filter((l) => l.board === 0 && !l.hang)

/** The level a group of trays is on. */
export const levelOfTray = (levels: Level[], t: Pick<SceneTray, 'shelf' | 'onBase'>) => levels.find((l) => levelKey(l) === levelKey({ shelf: t.shelf, board: 0, onBase: t.onBase }))

type Sized = Pick<SceneTray, 'widthMm' | 'depthMm' | 'heightMm' | 'standing'>

/** A tray as a prop for arrange / maxFit: a standing tray takes its leaning size. */
export const traySize = (t: Sized) => (t.standing
  ? (({ depthMm, heightMm }) => ({ lengthMm: t.widthMm, widthMm: depthMm, heightMm }))(standingSize(t.depthMm, t.heightMm))
  : { lengthMm: t.widthMm, widthMm: t.depthMm, heightMm: t.heightMm })

/** The part of the level a group may use: standing trays in one line against the back; from From left to `end` (default the level's end); task F.14: from From front back. */
const room = (level: Level, t: Pick<SceneTray, 'standing' | 'fromLeftMm' | 'fromFrontMm'>, end?: number): Level => ({
  ...level, ...(t.standing ? { hang: true, arm2: null } : {}), ...(t.fromLeftMm != null ? { x0: level.x0 + t.fromLeftMm, arm2: null } : {}),
  ...(t.fromFrontMm != null && !t.standing ? { z1: level.z1 - t.fromFrontMm, arm2: null } : {}), x1: end ?? level.x1,
})

/** How many of these trays fit on that level ("as many as fit"), from its From left up to `end`; 0 when the level is gone or too low. */
export function trayFill(u: WithBases, glass: GlassStyle, t: Sized & Pick<SceneTray, 'shelf' | 'onBase' | 'fromLeftMm' | 'fromFrontMm'>, end?: number): number {
  const level = levelOfTray(trayLevels(u, glass), t)
  if (!level) return 0
  const most = maxFit(room(level, t, end), traySize(t))
  if (end === undefined) return most
  // Beside something (`end`): trayPlaces fills the whole width before it starts a second row; when that runs past `end`, one row only.
  const past = trayPlaces(u, glass, { ...t, count: most }).some((q) => q.x + t.widthMm / 2 > end + 1)
  return past ? Math.min(most, Math.floor((end - level.x0 - (t.fromLeftMm ?? 0)) / t.widthMm)) : most
}

/** Where each tray of a group stands: centre x, z (unit frame) and the level's y (mm from the floor, lift included); DesignLayout.TrayPlaces. */
export function trayPlaces(u: WithBases, glass: GlassStyle, t: Sized & Pick<SceneTray, 'shelf' | 'onBase' | 'count' | 'fromLeftMm' | 'fromFrontMm' | 'positions'>): (PiecePosition & { y: number })[] {
  const level = levelOfTray(trayLevels(u, glass), t)
  if (!level) return []
  if (t.positions && !t.standing) return t.positions.map((q) => ({ ...q, y: level.y + (q.raiseMm ?? 0) }))
  let area = room(level, t)
  const across = Math.max(1, Math.min(t.count, Math.floor((area.x1 - area.x0) / t.widthMm)))
  if (t.fromLeftMm != null) area = { ...area, x1: area.x0 + across * t.widthMm } // packed side by side from From left
  if (t.fromFrontMm != null && !t.standing) area = { ...area, z0: area.z1 - Math.ceil(t.count / across) * traySize(t).widthMm } // task F.14: rows packed going back
  return arrange(area, traySize(t), t.count).map((q) => ({ ...q, y: level.y }))
}

/** Task F.14: where the group of trays is (its outer box, mm in the unit frame) and its level; null when the level is gone. */
export function trayGroup(u: WithBases, glass: GlassStyle, t: SceneTray): { level: Level; box: Box } | null {
  const level = levelOfTray(trayLevels(u, glass), t)
  const { lengthMm, widthMm } = traySize(t)
  const box = boxOf(trayPlaces(u, glass, t), lengthMm, widthMm)
  return level && box ? { level, box } : null
}

/**
 * Task F.14 (owner, 21 Dec 2026): Place a group of trays: Left, Right or Centre packs it side by side (Centre also puts it in
 * the middle front to back; standing trays stay against the back); Spread spreads it across the level as before.
 */
export function placeTrays(u: WithBases, glass: GlassStyle, t: SceneTray, place: Place): Pick<SceneTray, 'fromLeftMm' | 'fromFrontMm' | 'positions'> {
  if (t.positions) return { ...placeTrays(u, glass, { ...t, positions: null }, place), positions: null } // task K.3: in rows again
  const level = levelOfTray(trayLevels(u, glass), t)
  if (place === 'Spread' || !level) return { fromLeftMm: null, fromFrontMm: null }
  const width = level.x1 - level.x0
  const across = Math.max(1, Math.min(t.count, Math.floor(width / t.widthMm)))
  const spare = Math.max(0, width - across * t.widthMm)
  const fromLeftMm = Math.round(place === 'Left' ? 0 : place === 'Right' ? spare : spare / 2)
  if (t.standing) return { fromLeftMm, fromFrontMm: null }
  const deep = Math.ceil(t.count / across) * traySize(t).widthMm
  return { fromLeftMm, fromFrontMm: place === 'Centre' ? Math.max(0, Math.round((level.z1 - level.z0 - deep) / 2)) : t.fromFrontMm ?? null }
}

/** Task F.14: the group moved by dx (to the right) and dz (to the front), mm, packed from where it stands now; never past the left or front edge. */
export function nudgeTrays(u: WithBases, glass: GlassStyle, t: SceneTray, dx: number, dz: number): Pick<SceneTray, 'fromLeftMm' | 'fromFrontMm' | 'positions'> {
  if (t.positions) return { fromLeftMm: t.fromLeftMm ?? null, fromFrontMm: t.fromFrontMm ?? null, positions: shiftPieces(t.positions, dx, dz) }
  const g = trayGroup(u, glass, t)
  if (!g) return { fromLeftMm: t.fromLeftMm ?? null, fromFrontMm: t.fromFrontMm ?? null }
  return {
    fromLeftMm: Math.max(0, Math.round(g.box.x0 - g.level.x0) + dx),
    fromFrontMm: t.standing ? null : Math.max(0, Math.round(g.level.z1 - g.box.z1) - dz),
  }
}

/** Warnings for a unit's trays: not allowed there, the level is gone, too tall, or more than fit. */
export function trayWarnings(u: WithBases, glass: GlassStyle, trays: SceneTray[]): string[] {
  const levels = trayLevels(u, glass)
  return trays.flatMap((t, i) => {
    const name = `Trays ${i + 1}`
    const why = trayNotAllowed(u, t.shelf, t.onBase) ?? (t.standing && t.onBase ? FLAT_ON_BASE : t.standing && !isWallType(glass) ? NEEDS_BACK_PANEL : null)
    if (why) return [`${name}: ${why}`]
    const level = levelOfTray(levels, t)
    if (!level && t.onBase && u.bases?.[t.onBase - 1]) return [] // task F.36: its base's shelf is gone; the base's own warning says so
    if (!level) return [`${name}: ${levelLabel({ shelf: t.shelf, board: 0, onBase: t.onBase })} is ${GONE}.`]
    const placed = t.standing ? null : t.positions
    const tall = traySize(t).heightMm + Math.max(0, ...(placed ?? []).map((q) => q.raiseMm ?? 0))
    if (tall > level.clear) return [`${name}: too tall for ${onLevel(level)}: ${tall} mm${t.standing ? ' standing' : ''}, room for ${Math.max(0, Math.floor(level.clear))} mm.`]
    if (placed) return placed.some((q) => overhang(level, q, t.widthMm, t.depthMm) > 1) ? [`${name} runs past ${onLevel(level)}.`] : []
    const most = maxFit(room(level, t), traySize(t))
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
  /** Task K.3: turned about the upright axis (degrees, clockwise seen from above). */
  turn?: number
}

const [WALL, FLOOR] = [10, 6]

/**
 * One tray drawn from boxes, centred on 0, 0 with its bottom at 0: the body (floor and four rims) and the pads, rows from the back, columns left to right. Ring slots are two rolls with a slit between;
 * earring pads lean back a little; pendant pads lie flat.
 */
export function trayBoxes(t: Pick<SceneTray, 'padType' | 'widthMm' | 'depthMm' | 'heightMm' | 'rows' | 'columns' | 'standing'>): { body: TrayBox[]; pads: TrayBox[] } {
  const flat = flatBoxes(t)
  if (!t.standing) return flat
  // Stood on its front edge, pads to the front, leaning back: turned about x by 90° less the lean, then set on the level and
  // centred front to back on its footprint (standingSize).
  const a = Math.PI / 2 - (TRAY_LEAN_DEGREES * Math.PI) / 180
  const [c, s] = [Math.cos(a), Math.sin(a)]
  const turn = (b: TrayBox): TrayBox => ({ ...b, y: b.y * c - b.z * s + (t.depthMm / 2) * s, z: b.y * s + b.z * c - (t.heightMm * s) / 2, tilt: (b.tilt ?? 0) + a })
  return { body: flat.body.map(turn), pads: flat.pads.map(turn) }
}

function flatBoxes(t: Pick<SceneTray, 'padType' | 'widthMm' | 'depthMm' | 'heightMm' | 'rows' | 'columns'>): { body: TrayBox[]; pads: TrayBox[] } {
  const [W, D, H] = [t.widthMm, t.depthMm, t.heightMm]
  const body: TrayBox[] = [
    { x: 0, y: FLOOR / 2, z: 0, w: W, h: FLOOR, d: D },
    { x: 0, y: H / 2, z: -(D - WALL) / 2, w: W, h: H, d: WALL },
    { x: 0, y: H / 2, z: (D - WALL) / 2, w: W, h: H, d: WALL },
    { x: -(W - WALL) / 2, y: H / 2, z: 0, w: WALL, h: H, d: D - 2 * WALL },
    { x: (W - WALL) / 2, y: H / 2, z: 0, w: WALL, h: H, d: D - 2 * WALL },
  ]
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

/** Trays counted by kind (type, size, pads, colours, price), most first, the way the quotation groups them. */
export function countTrays<T extends SceneTray>(trays: T[]): { tray: T; count: number }[] {
  const groups = new Map<string, { tray: T; count: number }>()
  for (const t of trays) {
    const key = [t.trayTypeId ?? '', t.padType, t.widthMm, t.depthMm, t.heightMm, t.rows, t.columns, t.colourId ?? '', t.padColourId ?? '', t.rate ?? 0].join('|')
    const g = groups.get(key)
    if (g) g.count += t.count
    else groups.set(key, { tray: t, count: t.count })
  }
  return [...groups.values()].sort((a, b) => b.count - a.count)
}

/** "4 × 5 ring slots" */
export const padText = (t: Pick<SceneTray, 'rows' | 'columns' | 'padType'>) => `${t.rows} × ${t.columns} ${PAD_NAMES[t.padType].toLowerCase()}`
