// Shapes for the 3D view (task D.4, docs/06 §6), generated from the mm numbers. Plain functions, no Three.js, so they
// can be tested. Sizes go in as mm and come out in metres (1 scene unit = 1 m).
//
// Plan axes (plan.ts): x to the right, y down the screen = into the room. Scene axes: x the same, z = plan y, y up.

import type { GlassStyle } from '../../design-library/designLibraryApi'
import type { ShelfLook, TopShape } from '../siteDesignsApi'
import { along, outward, type Point } from '../plan/plan'

export const M = 0.001

/** Opening types that cut a hole through the wall; a Pillar is a column standing in front of it instead. */
const HOLE_TYPES = new Set(['Door', 'Entrance', 'Window', 'Gap', 'Other'])

export interface Rect {
  /** mm along the wall from its left end. */
  start: number
  end: number
  /** mm from the floor. */
  bottom: number
  top: number
}

export interface SceneOpening {
  type: string
  fromLeftMm: number
  widthMm: number
  fromFloorMm: number
  /** null = to the top of the wall. */
  heightMm: number | null
}

/** The holes an opening list makes in a wall (doors, entrance, windows, gaps), clipped to the wall. */
export function holesOf(lengthMm: number, heightMm: number, openings: SceneOpening[]): Rect[] {
  return openings
    .filter((o) => HOLE_TYPES.has(o.type))
    .map((o) => ({
      start: Math.max(0, o.fromLeftMm),
      end: Math.min(lengthMm, o.fromLeftMm + o.widthMm),
      bottom: Math.max(0, o.fromFloorMm),
      top: Math.min(heightMm, o.heightMm === null ? heightMm : o.fromFloorMm + o.heightMm),
    }))
    .filter((h) => h.end > h.start && h.top > h.bottom)
}

/**
 * The solid parts of a wall with holes cut out, as rectangles in mm (along the wall, up from the floor). The wall is cut
 * into vertical strips at every hole edge; each strip keeps what no hole covers.
 */
export function wallPieces(lengthMm: number, heightMm: number, holes: Rect[]): Rect[] {
  if (!(lengthMm > 0) || !(heightMm > 0)) return []
  const cuts = [...new Set([0, lengthMm, ...holes.flatMap((h) => [h.start, h.end])])].filter((x) => x >= 0 && x <= lengthMm).sort((a, b) => a - b)
  const pieces: Rect[] = []
  for (let i = 0; i < cuts.length - 1; i++) {
    const [start, end] = [cuts[i]!, cuts[i + 1]!]
    const covering = holes.filter((h) => h.start <= start && h.end >= end).sort((a, b) => a.bottom - b.bottom)
    let at = 0
    for (const h of covering) {
      if (h.bottom > at) pieces.push({ start, end, bottom: at, top: h.bottom })
      at = Math.max(at, h.top)
    }
    if (heightMm > at) pieces.push({ start, end, bottom: at, top: heightMm })
  }
  // Join strips side by side that have the same height range (fewer boxes to draw).
  const joined: Rect[] = []
  for (const p of pieces.sort((a, b) => a.bottom - b.bottom || a.top - b.top || a.start - b.start)) {
    const last = joined[joined.length - 1]
    if (last && last.bottom === p.bottom && last.top === p.top && last.end === p.start) last.end = p.end
    else joined.push({ ...p })
  }
  return joined
}

/**
 * How far a wall's outer face reaches past its ends, so neighbouring walls meet at the corner: for a corner of c degrees
 * inside the room, thickness ÷ tan(c / 2) (a 90° corner reaches out one thickness; a 270° corner pulls back one).
 */
export function cornerReach(thicknessMm: number, cornerDegrees: number): number {
  const c = Math.min(350, Math.max(10, cornerDegrees))
  const reach = thicknessMm / Math.tan(((c / 2) * Math.PI) / 180)
  return Math.max(-3 * thicknessMm, Math.min(3 * thicknessMm, reach))
}

/** A box in the scene: centre and size in metres, turned about the vertical axis. */
export interface Placed {
  position: [number, number, number]
  size: [number, number, number]
  rotationY: number
}

/** Turn about the vertical axis that points a box's own x along a plan direction (dx, dy). */
export const headingOf = (dx: number, dy: number) => Math.atan2(-dy, dx)

/** A wall rectangle as a scene box: on the wall line, `thicknessMm` thick, outside the room. */
export function placeWallPiece(a: Point, b: Point, r: Rect, thicknessMm: number, reachStartMm = 0, reachEndMm = 0, lengthMm = Math.hypot(b.x - a.x, b.y - a.y)): Placed {
  const start = r.start === 0 ? r.start - reachStartMm : r.start
  const end = r.end >= lengthMm ? r.end + reachEndMm : r.end
  const mid = along(a, b, (start + end) / 2)
  const out = outward(a, b)
  return {
    position: [(mid.x + (out.x * thicknessMm) / 2) * M, ((r.bottom + r.top) / 2) * M, (mid.y + (out.y * thicknessMm) / 2) * M],
    size: [Math.max(1, end - start) * M, (r.top - r.bottom) * M, thicknessMm * M],
    rotationY: headingOf(b.x - a.x, b.y - a.y),
  }
}

/** Where a wall unit's footprint centre sits and which way it faces: along the wall, its depth into the room. */
export function placeWallUnit(a: Point, b: Point, fromLeftMm: number, widthMm: number, depthMm: number) {
  const centre = along(a, b, fromLeftMm + widthMm / 2)
  const out = outward(a, b)
  return { x: (centre.x - (out.x * depthMm) / 2) * M, z: (centre.y - (out.y * depthMm) / 2) * M, rotationY: headingOf(b.x - a.x, b.y - a.y) }
}

/** A free-standing unit: centred on x, y, turned clockwise on the plan (same as freeUnitCorners). */
export function placeFreeUnit(xMm: number, yMm: number, rotationDegrees: number) {
  return { x: xMm * M, z: yMm * M, rotationY: -(rotationDegrees * Math.PI) / 180 }
}

/** Where the 3D view starts: from the front of the room (the far side from the first wall), above and a little to the side. */
const HOME_DIRECTION = [0.19, 0.57, 0.8] as const

/**
 * Task F.29: the camera spot and target (metres) that show the whole room in a picture of this shape (`aspect` = width / height),
 * however narrow. The corner nearest the camera counts at the floor only: its walls are cut low.
 */
export function roomView({ minX, minY, maxX, maxY }: { minX: number; minY: number; maxX: number; maxY: number }, heightMm: number, aspect: number, fovDegrees = 45) {
  const [dx, dy, dz] = HOME_DIRECTION.map((v) => v / Math.hypot(...HOME_DIRECTION)) as [number, number, number]
  const flat = Math.hypot(dx, dz)
  const right = [dz / flat, 0, -dx / flat] as const
  const up = [(-dx * dy) / flat, flat, (-dz * dy) / flat] as const
  const [cx, cy, cz, h] = [((minX + maxX) / 2) * M, (heightMm / 3) * M, ((minY + maxY) / 2) * M, heightMm * M]
  const tanUp = Math.tan((fovDegrees * Math.PI) / 360)
  const corners = [[minX, minY, h], [maxX, minY, h], [minX, maxY, h], [minX, minY, 0], [maxX, minY, 0], [minX, maxY, 0], [maxX, maxY, 0]] as const
  const far = Math.max(2, ...corners.map(([x, y, high]) => {
    const [px, py, pz] = [x * M - cx, high - cy, y * M - cz]
    const across = Math.abs(px * right[0] + pz * right[2]) / (tanUp * aspect)
    const above = Math.abs(px * up[0] + py * up[1] + pz * up[2]) / tanUp
    return px * dx + py * dy + pz * dz + Math.max(across, above)
  })) * 1.06
  return { position: [cx + dx * far, cy + dy * far, cz + dz * far] as const, target: [cx, cy, cz] as const }
}

/** What each box of a unit is painted with: "back" is the back panel (where a backdrop picture goes), "deck" the lining on top of the base. */
export type UnitPart = 'cabinet' | 'back' | 'deck' | 'shelf' | 'glass' | 'board' | 'pillar' | 'light' | 'drawer' | 'handle' | 'gap'

export interface PartBox {
  part: UnitPart
  /** Centre in metres in the unit's own frame: x across the width, y up from the floor, z to the front. */
  position: [number, number, number]
  size: [number, number, number]
  /** Task D.15: turned about the unit's x axis (a tilted tray; positive = back up). */
  tiltX?: number
}

export interface SceneUnitShape {
  widthMm: number
  heightMm: number
  depthMm: number
  baseHeightMm: number
  glassHeightMm: number
  shelfHeights: number[]
  boardCount: number
  boardLengthMm: number | null
  boardWidthMm: number | null
  /** Task D.10; missing = Flat. */
  topShape?: TopShape
  /** Task D.11: hung this many mm above the floor; missing or null = on the floor. */
  fromFloorMm?: number | null
  /** Task D.14; missing = off / 0. */
  mirrorBack?: boolean
  litShelves?: boolean
  /** Task D.21; missing = off. */
  topSpotlight?: boolean
  drawerCount?: number
  /** Task D.15; missing = Flat. */
  deckStyle?: DeckStyle
  deckSteps?: number
  deckRiseMm?: number
  /** Task D.17: an L counter's arm depths and corner side; missing = 600 mm and Left. */
  arm1DepthMm?: number
  arm2DepthMm?: number
  cornerSide?: CornerSide
  /** Task E.6: Dikko rails this many mm apart (missing or 0 = none); niche openings across and down (missing = 1). */
  railGapMm?: number
  nichesAcross?: number
  nichesDown?: number
  /** Task K.5: boxes joined into one; a list (an empty one too) = every box is a level of its own; null or missing = the rows are the levels. */
  nicheMerges?: NicheMerge[] | null
  /** Task K.2; missing = none. */
  shelfLooks?: ShelfLook[]
}

/** Task K.5: rows x columns boxes joined into one, from its bottom-left box (row 0 = lowest, column 0 = left). */
export interface NicheMerge {
  row: number
  column: number
  rows: number
  columns: number
}

/** Task K.3: a turn of whole degrees about a point of the unit's frame, clockwise seen from above (DesignLayout.Turn). */
export interface Turn {
  x: number
  z: number
  degrees: number
}

export function turnAbout(t: Turn, x: number, z: number, back = false): { x: number; z: number } {
  const a = ((back ? -t.degrees : t.degrees) * Math.PI) / 180
  const [c, s, dx, dz] = [Math.cos(a), Math.sin(a), x - t.x, z - t.z]
  return { x: t.x + dx * c - dz * s, z: t.z + dx * s + dz * c }
}

/** Task K.3: half the width and depth a turned footprint takes along the unit's own axes. */
export function halfFootprint(widthMm: number, depthMm: number, degrees = 0): { x: number; z: number } {
  if (!degrees) return { x: widthMm / 2, z: depthMm / 2 }
  const [c, s] = [Math.abs(Math.cos((degrees * Math.PI) / 180)), Math.abs(Math.sin((degrees * Math.PI) / 180))]
  return { x: (c * widthMm + s * depthMm) / 2, z: (s * widthMm + c * depthMm) / 2 }
}

/** Whole degrees from 0 to 359. */
export const wholeTurn = (degrees: number) => ((Math.round(degrees) % 360) + 360) % 360

/** Task K.2: how deep a level's standing panel is (mm): what stands on the level starts in front of it. */
export const BACK_PANEL_MM = 30
/** Task K.2: a level's own look (0 = deck, 1… = shelf from the bottom); undefined = as the whole unit. */
export const lookAt = (u: Pick<SceneUnitShape, 'shelfLooks'>, shelf: number) => u.shelfLooks?.find((l) => l.shelf === shelf)
/** Task K.2: is the light strip above this level on? */
export const litAt = (u: Pick<SceneUnitShape, 'shelfLooks' | 'litShelves'>, shelf: number) => lookAt(u, shelf)?.lit ?? !!u.litShelves
/** Task K.2: any level lit (it then takes one of the picture's real lights). */
export const anyLit = (u: Pick<SceneUnitShape, 'shelfLooks' | 'litShelves'>) => !!u.litShelves || !!u.shelfLooks?.some((l) => l.lit)
/** The heights above the base that really are shelves (levels 1… from the bottom). */
export const realShelves = (u: SceneUnitShape) => u.shelfHeights.filter((h) => h > 0 && Math.min(u.baseHeightMm, u.heightMm) + h < u.heightMm)

/** Task D.17 (same as the server's ShopUnit): an L counter's arms are 150 mm to 10 m deep, starting at 600 mm; arm 2 on the left or right. */
export const CORNER_SIDES = ['Left', 'Right'] as const
export type CornerSide = (typeof CORNER_SIDES)[number]
export const [MIN_ARM_MM, MAX_ARM_MM, DEFAULT_ARM_MM] = [150, 10_000, 600]
export const ARM_TOO_DEEP = "An arm must be narrower than the other arm's length."

/** Task D.15 (same as the server's ShopUnit): a flat, tilted or stepped deck; 2–4 steps; the back 20–600 mm higher. */
export const DECK_STYLES = ['Flat', 'Tilted', 'Stepped'] as const
export type DeckStyle = (typeof DECK_STYLES)[number]
export const [MIN_DECK_STEPS, MAX_DECK_STEPS, DEFAULT_DECK_STEPS] = [2, 4, 3]
export const [MIN_DECK_RISE_MM, MAX_DECK_RISE_MM, DEFAULT_DECK_RISE_MM] = [20, 600, 60]
export const DECK_TOP_MESSAGE = 'The deck would rise above the top of the unit.'
export const DECK_BOARDS_MESSAGE = 'A stepped deck has no room for boards: set the boards to 0.'
export const deckFits = (style: DeckStyle, riseMm: number, heightMm: number, baseHeightMm: number) => style === 'Flat' || riseMm < heightMm - baseHeightMm

/** A deck rising from z = front (height 0) to z = back (rise higher): a straight slope (steps 0) or even steps, the front one already a step up. */
export interface DeckSlope {
  front: number
  back: number
  rise: number
  steps: number
}

/** The deck's slope (DesignLayout.SlopeOf), or null when flat (a hexagon's or an outlined counter's deck always is). */
export function slopeOf(u: SceneUnitShape, glass: GlassStyle, front: number, back: number): DeckSlope | null {
  if (!u.deckStyle || u.deckStyle === 'Flat' || (isWallType(glass) && u.topShape === 'Hexagon') || hasOutline(u, glass)) return null
  return { front, back, rise: u.deckRiseMm ?? DEFAULT_DECK_RISE_MM, steps: u.deckStyle === 'Stepped' ? (u.deckSteps ?? DEFAULT_DECK_STEPS) : 0 }
}

/** How far above the deck the surface is at z (DesignLayout.RiseAt); 0 with no slope. */
export function slopeRise(s: DeckSlope | null | undefined, z: number): number {
  if (!s || s.front <= s.back) return 0
  const t = Math.min(1, Math.max(0, (s.front - z) / (s.front - s.back)))
  return s.steps > 1 ? (s.rise * Math.min(s.steps, Math.floor(t * s.steps) + 1)) / s.steps : s.rise * t
}

/** The deck's back and front (z) inside the side panels or glass, as levelsOf uses them. */
export function deckDepthRange(u: SceneUnitShape, glass: GlassStyle): [number, number] {
  const D = u.depthMm
  const G = Math.max(0, Math.min(u.glassHeightMm, u.heightMm - Math.min(u.baseHeightMm, u.heightMm)))
  return isWallType(glass) ? [-D / 2 + PANEL, D / 2 - (G > 0 && glass === 'Front' ? GLASS : 0)] : [-D / 2 + GLASS, D / 2 - GLASS]
}

/** Task D.14 (same as the server's ShopUnit): drawers in one row across a base at least this tall. */
export const MAX_DRAWERS = 6
export const MIN_DRAWER_BASE_MM = 150
export const DRAWER_BASE_MESSAGE = `Drawers need a base of at least ${MIN_DRAWER_BASE_MM} mm.`
export const drawersFit = (drawers: number, baseHeightMm: number) => !(drawers > 0) || baseHeightMm >= MIN_DRAWER_BASE_MM
/** Gap round each drawer front, and how far a light strip sits under its shelf (mm), as on the PDF. */
export const DRAWER_GAP = 8
export const LIGHT_BELOW = 12

/** Task E.6 (same as the server's ShopUnit): Dikko rails 20–300 mm apart (new boards start at 50); niche panels up to 6 × 6 openings, framed 60 mm. */
export const [MIN_RAIL_GAP_MM, MAX_RAIL_GAP_MM, DEFAULT_RAIL_GAP_MM] = [20, 300, 50]
export const [MAX_NICHES, NICHE_FRAME] = [6, 60]
export const RAIL_GAP_MESSAGE = `Enter 0 (no rails) or ${MIN_RAIL_GAP_MM} to ${MAX_RAIL_GAP_MM} mm between rails.`
const MAX_RAILS = 500
/** A rail's height and how far it stands off the back panel (mm). */
export const [RAIL_H, RAIL_D] = [10, 16]

/** One niche opening in mm in the unit's frame: x from the centre, y up from the unit's bottom. */
export interface Cell {
  x0: number
  x1: number
  y0: number
  y1: number
  /** The level it belongs to: its row, or (task K.5) the box's own number: row x openings across + column of its bottom-left opening. */
  shelf: number
}

/** Task K.5: is every box of this niche panel a level of its own? */
export const isBoxCase = (u: SceneUnitShape, glass: GlassStyle) => !!u.nicheMerges && nicheCells(u, glass).length > 0

const clampNiches = (n: number | undefined) => Math.min(MAX_NICHES, Math.max(1, Math.floor(n ?? 1)))

/** Task E.6 (DesignLayout.NicheCells): a flat wall unit's openings, bottom row first, left to right; empty for one opening. Task K.5: joined ones are one, with the frames between them. */
export function nicheCells(u: SceneUnitShape, glass: GlassStyle): Cell[] {
  const [across, down, F] = [clampNiches(u.nichesAcross), clampNiches(u.nichesDown), NICHE_FRAME]
  const B = Math.min(u.baseHeightMm, u.heightMm)
  const [cw, ch] = [(u.widthMm - (across + 1) * F) / across, (u.heightMm - B - (down + 1) * F) / down]
  if (!isWallType(glass) || (u.topShape ?? 'Flat') !== 'Flat' || across * down < 2 || !(cw > 0) || !(ch > 0)) return []
  return Array.from({ length: down * across }, (_, i) => i).flatMap((i) => {
    const [r, c] = [Math.floor(i / across), i % across]
    const [x0, y0] = [-u.widthMm / 2 + F + c * (cw + F), B + F + r * (ch + F)]
    const m = u.nicheMerges?.find((k) => covers(k, r, c))
    if (!m) return [{ x0, x1: x0 + cw, y0, y1: y0 + ch, shelf: u.nicheMerges ? i : r }]
    return m.row === r && m.column === c ? [{ x0, x1: x0 + m.columns * (cw + F) - F, y0, y1: y0 + m.rows * (ch + F) - F, shelf: i }] : []
  })
}

const covers = (m: NicheMerge, row: number, column: number) => row >= m.row && row < m.row + m.rows && column >= m.column && column < m.column + m.columns

/** Task K.5: a box of a niche case, with its place in the grid and in the picture (mm in the unit's frame, y up from its bottom). */
export interface NicheBox extends Cell, NicheMerge {
  /** 1, 2, 3… as one reads them: the top row first, from the left. */
  no: number
}

/** Task K.5: the boxes of a niche case as one reads them, joined ones once; [] when it is no box case. */
export function nicheBoxes(u: SceneUnitShape, glass: GlassStyle): NicheBox[] {
  if (!isBoxCase(u, glass)) return []
  const across = clampNiches(u.nichesAcross)
  return nicheCells(u, glass)
    .map((c) => {
      const [row, column] = [Math.floor(c.shelf / across), c.shelf % across]
      const { rows, columns } = u.nicheMerges!.find((m) => m.row === row && m.column === column) ?? { rows: 1, columns: 1 }
      return { ...c, row, column, rows, columns }
    })
    .sort((a, b) => b.row + b.rows - a.row - a.rows || a.column - b.column)
    .map((b, i) => ({ ...b, no: i + 1 }))
}

/** Task K.5: the merges with these boxes (their numbers) joined into one; null when they do not make a full rectangle of two or more. */
export function joinBoxes(u: SceneUnitShape, glass: GlassStyle, numbers: number[]): NicheMerge[] | null {
  const chosen = nicheBoxes(u, glass).filter((b) => numbers.includes(b.shelf))
  if (chosen.length < 2) return null
  const [row, column] = [Math.min(...chosen.map((b) => b.row)), Math.min(...chosen.map((b) => b.column))]
  const [rows, columns] = [Math.max(...chosen.map((b) => b.row + b.rows)) - row, Math.max(...chosen.map((b) => b.column + b.columns)) - column]
  if (chosen.reduce((s, b) => s + b.rows * b.columns, 0) !== rows * columns) return null
  return [...u.nicheMerges!.filter((m) => !chosen.some((b) => b.row === m.row && b.column === m.column)), { row, column, rows, columns }]
}

/** Task K.5: the frame round and between the boxes of a case as [centre x, centre y, width, height]; none inside a joined box. */
function boxFrame(u: SceneUnitShape, glass: GlassStyle): [number, number, number, number][] {
  const [across, down, F, W] = [clampNiches(u.nichesAcross), clampNiches(u.nichesDown), NICHE_FRAME, u.widthMm]
  const B = Math.min(u.baseHeightMm, u.heightMm)
  const [cw, ch] = [(W - (across + 1) * F) / across, (u.heightMm - B - (down + 1) * F) / down]
  const boxAt = (r: number, c: number) => (r < 0 || c < 0 || r >= down || c >= across ? -1 : (u.nicheMerges!.findIndex((m) => covers(m, r, c)) + 1 || -(r * across + c) - 2))
  const [x, y] = [(c: number) => -W / 2 + F / 2 + c * (cw + F), (r: number) => B + F / 2 + r * (ch + F)] // the middle of the bar before column c, under row r
  const out: [number, number, number, number][] = []
  if (!nicheCells(u, glass).length) return out
  for (let r = 0; r <= down; r++) for (let c = 0; c <= across; c++) {
    if (r < down && boxAt(r, c - 1) !== boxAt(r, c)) out.push([x(c), y(r) + (F + ch) / 2, F, ch])
    if (c < across && boxAt(r - 1, c) !== boxAt(r, c)) out.push([x(c) + (F + cw) / 2, y(r), cw, F])
    if (new Set([boxAt(r, c), boxAt(r - 1, c), boxAt(r, c - 1), boxAt(r - 1, c - 1)]).size > 1) out.push([x(c), y(r), F, F])
  }
  return out
}

/** Task E.6 (DesignLayout.RailHeights): Dikko rails every railGapMm above the deck up to the top of the opening; none on niches or hexagons. */
export function railHeights(u: SceneUnitShape, glass: GlassStyle): number[] {
  const gap = u.railGapMm ?? 0
  const B = Math.min(u.baseHeightMm, u.heightMm)
  const G = Math.max(0, Math.min(u.glassHeightMm, u.heightMm - B))
  if (!isWallType(glass) || u.topShape === 'Hexagon' || gap < MIN_RAIL_GAP_MM || nicheCells(u, glass).length > 0) return []
  const top = (G > 0 ? B + G : u.heightMm - PANEL) - SHELF
  const out: number[] = []
  for (let k = 1; k <= MAX_RAILS && B + k * gap < top; k++) out.push(B + k * gap)
  return out
}

/** Panel thickness (sides, back, top) and glass thickness, in mm. */
export const PANEL = 18
export const GLASS = 6
export const SHELF = 12
export const BOARD = 20

/**
 * The boxes a unit is drawn with (decided 27 Nov 2026): a closed base; above it a lined deck; wall-type units (glass
 * Front or None) get a back panel, sides and a top (a canopy above the glass when there is room), with the glass at the
 * front; counters and islands (Box) a glass box with a lid on the base; towers (AllRound) glass on all four sides. Shelves
 * sit at their heights above the base; boards stand against the back of wall-type units and lie on the deck of the others.
 * Glass is drawn only when the glass height is above 0.
 */
export function unitParts(u: SceneUnitShape, glass: GlassStyle): PartBox[] {
  const [W, H, D, B] = [u.widthMm, u.heightMm, u.depthMm, Math.min(u.baseHeightMm, u.heightMm)]
  if (!(W > 0 && H > 0 && D > 0)) return []
  const G = Math.max(0, Math.min(u.glassHeightMm, H - B))
  const out: PartBox[] = []
  const box = (part: UnitPart, x: number, y: number, z: number, w: number, h: number, d: number, tiltX = 0) => {
    if (w > 0 && h > 0 && d > 0) out.push({ part, position: [x * M, y * M, z * M], size: [w * M, h * M, d * M], ...(tiltX ? { tiltX } : {}) })
  }
  const wallType = glass === 'Front' || glass === 'None'
  const glassTop = B + G

  // Task D.16: a round, oval or hexagon counter is drawn from its outline (outlineSlabs, ShopScene); here only its boards.
  // Task D.17: an L's boards lie across the middle of arm 1.
  if (hasOutline(u, glass)) {
    const [L, BW] = [u.boardLengthMm ?? 0, u.boardWidthMm ?? 0]
    const a1 = u.topShape === 'LShape' ? (u.arm1DepthMm ?? DEFAULT_ARM_MM) : 0
    const [zc, bd] = a1 ? [D / 2 - a1 / 2, Math.min(BW, D - 2 * GLASS, a1 - 2 * GLASS)] : [0, Math.min(BW, D - 2 * GLASS)]
    for (const x of boardCentres(u, glass)) box('board', x, B + 2 + BOARD / 2, zc, L, BOARD, bd)
    return out
  }

  // Task D.11: a hexagon's body, back and glass are drawn from its outline (ShopScene); here only its shelves, cut to its width.
  if (wallType && u.topShape === 'Hexagon') {
    realShelves(u).forEach((h, i) => {
      const w = 2 * hexHalfWidthAt(u, B + h) - 4
      const full = D - PANEL - 40
      const d = Math.min(full, lookAt(u, i + 1)?.depthMm ?? full)
      const z = PANEL / 2 - (full - d) / 2
      box('shelf', 0, B + h, z, w, SHELF, d)
      if (litAt(u, i)) box('light', 0, B + h, z + d / 2 + 3, w - 2 * PANEL, SHELF, 6)
    })
    return out
  }

  if (B > 0) box('cabinet', 0, B / 2, 0, W, B, D)
  box('deck', 0, B + 1, 0, W - 2, 2, D - 2)
  // Task D.15: steps as solid risers (front one lowest), or a tilted tray with a riser under its back edge.
  const [dz0, dz1] = deckDepthRange(u, glass)
  const slope = slopeOf(u, glass, dz1, dz0)
  const tilt = slope && slope.steps < 2 ? Math.atan2(slope.rise, dz1 - dz0) : 0
  if (slope) {
    const [iw, depth] = [innerWidth(u, glass) - 2, dz1 - dz0]
    if (slope.steps > 1) {
      const d = depth / slope.steps
      for (let i = 0; i < slope.steps; i++) {
        const h = (slope.rise * (i + 1)) / slope.steps
        box('deck', 0, B + 2 + h / 2, dz1 - d * (i + 0.5), iw, h, d)
      }
    } else {
      box('deck', 0, B + 2 + slope.rise / 2, (dz0 + dz1) / 2, iw, SHELF, Math.hypot(depth, slope.rise), tilt)
      box('deck', 0, B + 2 + slope.rise / 2, dz0 + SHELF / 2, iw, slope.rise, SHELF)
    }
  }

  if (wallType) {
    box('back', 0, (B + H) / 2, -D / 2 + PANEL / 2, W, H - B, PANEL)
    box('cabinet', -W / 2 + PANEL / 2, (B + H) / 2, PANEL / 2, PANEL, H - B, D - PANEL)
    box('cabinet', W / 2 - PANEL / 2, (B + H) / 2, PANEL / 2, PANEL, H - B, D - PANEL)
    if (G > 0 && H - glassTop > PANEL) box('cabinet', 0, (glassTop + H) / 2, PANEL / 2, W - 2 * PANEL, H - glassTop, D - PANEL)
    else box('cabinet', 0, H - PANEL / 2, PANEL / 2, W - 2 * PANEL, PANEL, D - PANEL)
    const cells = nicheCells(u, glass)
    if (G > 0 && glass === 'Front' && !cells.length) box('glass', 0, B + G / 2, D / 2 - GLASS / 2, W - 2 * PANEL, G, GLASS)
    // Task E.6: a niche panel: a 60 mm frame round and between the openings, each with its glass and a spotlight puck at its top.
    if (cells.length) {
      const across = clampNiches(u.nichesAcross)
      if (u.nicheMerges) for (const [x, y, w, h] of boxFrame(u, glass)) box('cabinet', x, y, PANEL / 2, w, h, D - PANEL)
      const xs = u.nicheMerges ? [] : [...cells.slice(0, across).map((c) => c.x0 - NICHE_FRAME / 2), W / 2 - NICHE_FRAME / 2]
      const ys = u.nicheMerges ? [] : [...cells.filter((_, i) => i % across === 0).map((c) => c.y0 - NICHE_FRAME / 2), H - NICHE_FRAME / 2]
      for (const x of xs) box('cabinet', x, (B + H) / 2, PANEL / 2, NICHE_FRAME, H - B, D - PANEL)
      for (const y of ys) box('cabinet', 0, y, PANEL / 2, W, NICHE_FRAME, D - PANEL)
      for (const c of cells) {
        const [cx, cw, ch] = [(c.x0 + c.x1) / 2, c.x1 - c.x0, c.y1 - c.y0]
        if (G > 0) box('glass', cx, (c.y0 + c.y1) / 2, D / 2 - GLASS / 2, cw, ch, GLASS)
        if (!u.nicheMerges || litAt(u, c.shelf)) box('light', cx, c.y1 - 3, 0, Math.min(80, cw / 2), 6, Math.min(80, D / 3))
      }
    }
    // Task E.6: Dikko rails across the back panel.
    for (const y of railHeights(u, glass)) box('board', 0, y, -D / 2 + PANEL + RAIL_D / 2, W - 2 * PANEL, RAIL_H, RAIL_D)
  } else if (G > 0) {
    box('glass', 0, B + G / 2, D / 2 - GLASS / 2, W, G, GLASS)
    box('glass', 0, B + G / 2, -D / 2 + GLASS / 2, W, G, GLASS)
    box('glass', -W / 2 + GLASS / 2, B + G / 2, 0, GLASS, G, D - 2 * GLASS)
    box('glass', W / 2 - GLASS / 2, B + G / 2, 0, GLASS, G, D - 2 * GLASS)
    if (glass === 'Box' || H - glassTop <= PANEL) box('glass', 0, glassTop + GLASS / 2, 0, W, GLASS, D)
    else box('cabinet', 0, (glassTop + H) / 2, 0, W, H - glassTop, D)
  }

  const inner = wallType ? W - 2 * PANEL : W - 2 * GLASS
  const [shelfZ, shelfD] = [wallType ? PANEL / 2 : 0, D - (wallType ? PANEL : 2 * GLASS) - 40]
  // Task E.7: a Dikko board's shelf heights are rows of props on the rails, not shelves.
  const shelves = realShelves(u)
  if (!nicheCells(u, glass).length && !railHeights(u, glass).length) shelves.forEach((h, i) => {
    const d = Math.min(shelfD, lookAt(u, i + 1)?.depthMm ?? shelfD) // task K.2: a shallower shelf still starts at the back
    const z = shelfZ - (shelfD - d) / 2
    box('shelf', 0, B + h, z, inner - 4, SHELF, d)
    // Task D.14: a warm-white strip along the shelf's front edge (seen from above and below); it lights the level under it.
    if (litAt(u, i)) box('light', 0, B + h, z + d / 2 + 3, inner - 4, SHELF, 6)
  })
  if (!isBoxCase(u, glass) && litAt(u, shelves.length)) {
    // ...and one along the top of the opening (under the top panel, or under a counter's lid), just behind the glass.
    const top = wallType ? (G > 0 && H - glassTop > PANEL ? glassTop : H - PANEL) : G > 0 ? glassTop : null
    if (top !== null && top - B > LIGHT_BELOW) box('light', 0, top - LIGHT_BELOW, D / 2 - GLASS - 25, inner - 40, 6, 10)
  }
  const drawers = Math.min(MAX_DRAWERS, Math.max(0, Math.floor(u.drawerCount ?? 0)))
  if (drawers > 0 && drawersFit(drawers, B)) {
    // Task D.14: drawer fronts standing a little out of the base over a dark recess (the gaps), each with a handle near its top.
    box('gap', 0, B / 2, D / 2 + 1, W - 2, B - 2, 2)
    const fw = W / drawers
    const hw = Math.min(120, fw * 0.4)
    const hy = B - Math.min(50, B * 0.3)
    for (let i = 0; i < drawers; i++) {
      const x = -W / 2 + fw * (i + 0.5)
      box('drawer', x, B / 2, D / 2 + 3, fw - 2 * DRAWER_GAP, B - 2 * DRAWER_GAP, 6)
      box('handle', x, hy, D / 2 + 13, hw, 12, 14)
    }
  }

  const [L, BW] = [u.boardLengthMm ?? 0, u.boardWidthMm ?? 0]
  for (const x of boardCentres(u, glass)) {
    if (wallType) box('board', x, B + BW / 2, -D / 2 + PANEL + BOARD / 2, L, BW, BOARD)
    else box('board', x, B + 2 + slopeRise(slope, 0) + BOARD / 2, 0, L, BOARD, Math.min(BW, D - 2 * GLASS), tilt) // lies on a tilted deck too
  }
  return out
}

/** Gap between the arch's crown and the opening's top, and the edge trim's width, in mm (task D.10). */
export const ARCH_CROWN = 40
export const ARCH_TRIM = 20

/** An arched top in mm in the unit's frame: across the inner width (centred), from y = spring up by rise; top = the opening's top. */
export interface Arch {
  span: number
  spring: number
  rise: number
  top: number
  radius: number
}

/**
 * The arch of a wall-type unit (task D.10; DesignLayout.Arch on the server): a half circle (Round) or a rise of 1/6 of the
 * span (Shallow), lowered so it stays 50 mm above the top shelf and ARCH_CROWN below the opening's top (the top panel, or
 * the canopy above shorter glass). Null = flat, a counter, or too little room for a curve.
 */
export function archOf(u: SceneUnitShape, glass: GlassStyle): Arch | null {
  if ((u.topShape !== 'RoundArch' && u.topShape !== 'ShallowArch') || !isWallType(glass)) return null
  const [H, B] = [u.heightMm, Math.min(u.baseHeightMm, u.heightMm)]
  const G = Math.max(0, Math.min(u.glassHeightMm, H - B))
  const top = G > 0 && H - (B + G) > PANEL ? B + G : H - PANEL
  const span = u.widthMm - 2 * PANEL
  const shelves = u.shelfHeights.filter((h) => h > 0 && B + h < H)
  const lowest = B + (shelves.length > 0 ? Math.max(...shelves) + SHELF : 0) + 50
  const rise = Math.min(u.topShape === 'RoundArch' ? span / 2 : span / 6, top - ARCH_CROWN - lowest)
  if (!(span > 0) || rise < 30) return null
  return { span, spring: top - ARCH_CROWN - rise, rise, top, radius: (span * span / 4 + rise * rise) / (2 * rise) }
}

/** SVG path parts for an arch drawn front-on (y flipped by yOf): the filled corners above the curve, and the curve alone. */
export function archPaths(a: Arch, left: number, yOf: (mm: number) => number) {
  const [x0, x1, ys, r] = [left + PANEL, left + PANEL + a.span, yOf(a.spring), a.radius]
  const curve = `M${x0},${ys} A${r},${r} 0 0 1 ${x1},${ys}`
  return { corners: `M${x0},${yOf(a.top)} L${x0},${ys} A${r},${r} 0 0 1 ${x1},${ys} L${x1},${yOf(a.top)} Z`, curve }
}

/** Task D.11: shapes cut out of a front panel; arches have their own drawing and hexagons a body. */
export const isCutOut = (s: TopShape | undefined) => s === 'RoundedRectangle' || s === 'Pill' || s === 'Circle'

/** Corner radius of a rounded rectangle as a share of its shorter side (decided 2 Dec 2026). */
export const ROUNDED_CORNER = 0.15

/** The display opening of a wall-type unit in mm (x from the centre, y up from the unit's bottom); DesignLayout.Opening. */
export function openingOf(u: SceneUnitShape, glass: GlassStyle) {
  if (!isWallType(glass)) return null
  const [H, B] = [u.heightMm, Math.min(u.baseHeightMm, u.heightMm)]
  const G = Math.max(0, Math.min(u.glassHeightMm, H - B))
  const top = G > 0 && H - (B + G) > PANEL ? B + G : H - PANEL
  const half = u.widthMm / 2 - PANEL
  return half > 0 && top - B > 0 ? { x0: -half, x1: half, y0: B, y1: top } : null
}

/** A rectangle centred on cx, cy with corners rounded by r, counter-clockwise, 8 steps a quarter (DesignLayout.RoundedBox). */
export function roundedBox(cx: number, cy: number, halfW: number, halfH: number, r: number, steps = 8): Point[] {
  const corners: [number, number, number][] = [[halfW - r, halfH - r, 0], [-(halfW - r), halfH - r, 90], [-(halfW - r), -(halfH - r), 180], [halfW - r, -(halfH - r), 270]]
  return corners.flatMap(([x, y, from]) => Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + (90 * i) / steps) * Math.PI) / 180
    return { x: cx + x + r * Math.cos(a), y: cy + y + r * Math.sin(a) }
  }))
}

/**
 * True when an outline has real area (over 1 mm²). A hole squeezed to a point (a unit typed tiny, digit by digit) crashes
 * three.js's triangulation, so the 3D scene leaves such holes out.
 */
export function hasArea(pts: Point[]): boolean {
  let twice = 0
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [pts[i]!, pts[(i + 1) % pts.length]!]
    twice += a.x * b.y - b.x * a.y
  }
  return Math.abs(twice) / 2 > 1
}

/** The hole of a cut-out shape in mm in the unit's frame, centred in the opening; [] for other shapes (DesignLayout.Hole). */
export function holeOf(u: SceneUnitShape, glass: GlassStyle): Point[] {
  const o = isCutOut(u.topShape) ? openingOf(u, glass) : null
  if (!o) return []
  let [w, h] = [o.x1 - o.x0, o.y1 - o.y0]
  const shorter = Math.min(w, h)
  if (u.topShape === 'Circle') [w, h] = [shorter, shorter]
  const r = u.topShape === 'RoundedRectangle' ? shorter * ROUNDED_CORNER : shorter / 2
  return roundedBox(0, (o.y0 + o.y1) / 2, w / 2, h / 2, r)
}

/** A hexagon with flat top and bottom, counter-clockwise from the right point (DesignLayout.Hexagon). */
export const hexPoints = (halfW: number, y0: number, y1: number): Point[] => {
  const mid = (y0 + y1) / 2
  return [{ x: halfW, y: mid }, { x: halfW / 2, y: y1 }, { x: -halfW / 2, y: y1 }, { x: -halfW, y: mid }, { x: -halfW / 2, y: y0 }, { x: halfW / 2, y: y0 }]
}

/** The hexagon's inside, PANEL in from the body. */
export const hexInner = (u: SceneUnitShape) => hexPoints(u.widthMm / 2 - PANEL, PANEL, u.heightMm - PANEL)

/** Half the inside width of a hexagon at height y above its bottom (0 outside it). */
export function hexHalfWidthAt(u: SceneUnitShape, y: number): number {
  const [hw, y0, y1] = [u.widthMm / 2 - PANEL, PANEL, u.heightMm - PANEL]
  if (hw <= 0 || y < y0 || y > y1) return 0
  return hw - ((hw / 2) * Math.abs(y - (y0 + y1) / 2)) / ((y1 - y0) / 2)
}

/** A niche's body front-on (mm, unit frame): its frame's outline, its opening, and the flat floor in it. */
export interface NicheBody {
  outer: Point[]
  inner: Point[]
  floor: { y: number; half: number }
}

/**
 * Task K.2b: a niche made as a counter: one opening without a base, that hangs or has a shape of its own. Its frame follows the shape, and what stands
 * in it stands on its lined bottom (the frame's lower bar is drawn under it), or on a flat floor across a round one. Null for anything else (a hexagon has its own drawing, but
 * opens like a niche: {@link isNiche}).
 */
export function nicheBody(u: SceneUnitShape, glass: GlassStyle): NicheBody | null {
  const shape = u.topShape ?? 'Flat'
  if (!isNiche(u, glass) || shape === 'Hexagon') return null
  const [half, H, P] = [u.widthMm / 2, u.heightMm, PANEL]
  if (isCutOut(shape)) {
    const [w, h] = [half - P, H / 2 - P]
    const [hw, hh] = shape === 'Circle' ? [Math.min(w, h), Math.min(w, h)] : [w, h]
    const r = shape === 'RoundedRectangle' ? 2 * Math.min(hw, hh) * ROUNDED_CORNER : Math.min(hw, hh)
    // A fifth of the corner up, the opening is 0.4 of it narrower on each side.
    return { outer: roundedBox(0, H / 2, hw + P, hh + P, r + P, 24), inner: roundedBox(0, H / 2, hw, hh, r, 24), floor: { y: H / 2 - hh + 0.2 * r, half: hw - 0.4 * r } }
  }
  const floor = { y: 2, half: half - P }
  const under = u.fromFloorMm ? -P : 0 // standing on the floor it has no bar under it, which would be in the floor
  const box = (x: number, y0: number, y1: number): Point[] => [{ x, y: y0 }, { x, y: y1 }, { x: -x, y: y1 }, { x: -x, y: y0 }]
  const arch = archOf(u, glass)
  if (!arch) return { outer: box(half, under, H), inner: box(half - P, 0, H - P), floor }
  const round = (x: number, y0: number, spring: number, rise: number): Point[] => {
    const r = (x * x + rise * rise) / (2 * rise)
    const from = Math.asin(Math.min(1, x / r))
    return [{ x: -x, y: y0 }, { x, y: y0 }, ...Array.from({ length: 41 }, (_, i) => { const a = from * (1 - i / 20); return { x: r * Math.sin(a), y: spring + rise - r + r * Math.cos(a) } })]
  }
  const rise = arch.rise * (half / (arch.span / 2))
  return { outer: round(half, under, H - rise, rise), inner: round(half - P, 0, arch.spring, arch.rise), floor }
}

/**
 * `nicheMerges` null = made before counters could be designed on their own (or straight in a shop): drawn, filled and checked as before, so an
 * older or quoted design never changes. A list, also an empty one, = made as a counter; its copies and its place in a shop keep it.
 */
export const isNiche = (u: SceneUnitShape, glass: GlassStyle) =>
  !!u.nicheMerges && isWallType(glass) && !(u.baseHeightMm > 0) && u.widthMm > 4 * PANEL && u.heightMm > 4 * PANEL && ((u.topShape ?? 'Flat') !== 'Flat' || u.fromFloorMm != null) &&
  !nicheCells(u, glass).length && !(u.railGapMm! > 0) && !realShelves(u).length && !(u.boardCount > 0)

/** The opening of a unit whose shape limits what stands in it (mm, unit frame): a niche's, a hexagon's; null = straight sides and top. */
export const curveOf = (u: SceneUnitShape, glass: GlassStyle): Point[] | null =>
  (u.topShape ?? 'Flat') === 'Flat' || !isNiche(u, glass) ? null : u.topShape === 'Hexagon' ? hexInner(u) : nicheBody(u, glass)!.inner

/** How high a convex opening reaches at x (with `way` -1: how low, as a negative number). */
export function topAt(pts: Point[], x: number, way: 1 | -1 = 1): number {
  let top = -Infinity
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!
    if (Math.min(a.x, b.x) > x || Math.max(a.x, b.x) < x) return
    top = Math.max(top, a.x === b.x ? Math.max(way * a.y, way * b.y) : way * (a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x)))
  })
  return top
}

/** An SVG path of a closed outline in the unit's frame, drawn front-on: x from the unit's centre, y up through yOf. */
export const outlinePath = (pts: Point[], centre: number, yOf: (mm: number) => number) =>
  pts.length ? `M${pts.map((p) => `${centre + p.x},${yOf(p.y)}`).join(' L')} Z` : ''

/** Wall-type units (glass Front or None) have a back panel and side panels; the others are open or glass boxes. */
export const isWallType = (glass: GlassStyle) => glass === 'Front' || glass === 'None'

/** The inside width between the side panels (wall type) or the glass. */
export const innerWidth = (u: SceneUnitShape, glass: GlassStyle) => u.widthMm - 2 * (isWallType(glass) ? PANEL : GLASS)

/** Centres (mm across the width from the unit's centre) of the unit's boards, spread evenly. */
export function boardCentres(u: SceneUnitShape, glass: GlassStyle): number[] {
  const n = Math.max(0, Math.min(20, u.boardCount))
  const [L, BW] = [u.boardLengthMm ?? 0, u.boardWidthMm ?? 0]
  if (!(n > 0 && L > 0 && BW > 0)) return []
  const inner = innerWidth(u, glass)
  const gap = Math.max(0, (inner - n * L) / (n + 1))
  return Array.from({ length: n }, (_, k) => -inner / 2 + gap + L / 2 + k * (L + gap))
}

/** Task D.16: the outlines a free-standing counter can have (DesignLayout.IsOutline); task D.17: and the L. */
const isOutline = (shape: TopShape | null | undefined) => shape === 'Circle' || shape === 'Oval' || shape === 'Hexagon' || shape === 'LShape'

/** Task D.16: a counter (glass Box or All round) drawn by its round, oval, hexagon (task D.17: or L) outline seen from above (DesignLayout.HasOutline). */
export const hasOutline = (u: { topShape?: TopShape | null }, glass: GlassStyle) => !isWallType(glass) && isOutline(u.topShape)

type ArmSizes = { widthMm: number; depthMm: number; arm1DepthMm?: number; arm2DepthMm?: number; cornerSide?: CornerSide }

/**
 * Task D.17: an L seen from above, centred, x across the width and y to the front (DesignLayout.LOutline): arm 1 the full
 * width along the front, arm 2 the full depth on the corner side; every edge moved `inset` mm inwards.
 */
export function lOutline(u: ArmSizes, inset: number): Point[] {
  const [a, b, t] = [u.widthMm / 2, u.depthMm / 2, inset]
  const [a1, a2] = [u.arm1DepthMm ?? DEFAULT_ARM_MM, u.arm2DepthMm ?? DEFAULT_ARM_MM]
  const s = u.cornerSide === 'Right' ? -1 : 1 // the right-hand L is the left one mirrored
  return [[-a + t, -b + t], [-a + a2 - t, -b + t], [-a + a2 - t, b - a1 + t], [a - t, b - a1 + t], [a - t, b - t], [-a + t, b - t]].map(([x, y]) => ({ x: s * x!, y: y! }))
}

/** Task D.17: arm 2 of an L counter, x and z in the unit's frame; its props face outwards (facing -1 = left, +1 = right). */
export interface ArmArea {
  x0: number
  x1: number
  z0: number
  z1: number
  facing: -1 | 1
}

/** Task D.17: an L counter's two arms as boxes inside its outline moved `inset` mm inwards (DesignLayout.LArms). */
export function lArms(u: ArmSizes, inset: number): { arm1: Omit<ArmArea, 'facing'>; arm2: ArmArea } {
  const [a, b, t] = [u.widthMm / 2, u.depthMm / 2, inset]
  const split = b - (u.arm1DepthMm ?? DEFAULT_ARM_MM) + t // where arm 1's inside starts
  const [x0, x1] = [-a + t, -a + (u.arm2DepthMm ?? DEFAULT_ARM_MM) - t]
  const arm2: ArmArea = u.cornerSide === 'Right' ? { x0: -x1, x1: -x0, z0: -b + t, z1: split, facing: 1 } : { x0, x1, z0: -b + t, z1: split, facing: -1 }
  return { arm1: { x0: -a + t, x1: a - t, z0: split, z1: b - t }, arm2 }
}

/** Points on a round or oval outline (DesignLayout.OutlinePoints): within 1 mm of the curve up to 1,900 mm across. */
export const OUTLINE_POINTS = 72

/**
 * Task D.16: an outline seen from above, centred, x across the width and y across the depth (DesignLayout.Outline): an
 * ellipse (Circle, Oval), a hexagon with its points left and right, or the four corners of a rectangle (any other shape).
 */
export function outlineOf(shape: TopShape | null | undefined, widthMm: number, depthMm: number): Point[] {
  const [a, b] = [widthMm / 2, depthMm / 2]
  if (shape === 'Hexagon') return [{ x: a, y: 0 }, { x: a / 2, y: b }, { x: -a / 2, y: b }, { x: -a, y: 0 }, { x: -a / 2, y: -b }, { x: a / 2, y: -b }]
  if (shape === 'Circle' || shape === 'Oval') {
    return Array.from({ length: OUTLINE_POINTS }, (_, i) => {
      const t = (2 * Math.PI * i) / OUTLINE_POINTS
      return { x: a * Math.cos(t), y: b * Math.sin(t) }
    })
  }
  return [{ x: -a, y: -b }, { x: a, y: -b }, { x: a, y: b }, { x: -a, y: b }]
}

/** Task D.16: half the width and depth of the largest box inside a counter's outline, inside its glass (DesignLayout.OutlineBox). */
export function outlineBox(u: SceneUnitShape, glass: GlassStyle): { x: number; z: number } | null {
  if (!hasOutline(u, glass) || u.topShape === 'LShape') return null // task D.17: an L's levels are its arms (levelsOf)
  const [a, b] = [u.widthMm / 2 - GLASS, u.depthMm / 2 - GLASS]
  return u.topShape === 'Hexagon' ? { x: a / 2, z: b } : { x: a / Math.SQRT2, z: b / Math.SQRT2 }
}

/** A flat piece of an outlined counter: its outline seen from above (and a hole for the glass ring), from `bottom` up by `height` mm. */
export interface Slab {
  part: UnitPart
  outline: Point[]
  hole?: Point[]
  bottom: number
  height: number
}

/** Task K.2: what is left of an outline behind the line y = front (a shallower shelf). */
function cutFront(pts: Point[], front: number): Point[] {
  return pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length]!
    const crosses = p.y > front !== q.y > front
    return [...(p.y > front ? [] : [p]), ...(crosses ? [{ x: p.x + ((q.x - p.x) * (front - p.y)) / (q.y - p.y), y: front }] : [])]
  })
}

/**
 * Task D.16: an outlined counter as slabs, like unitParts' boxes: the base, the deck lining, a glass ring with a glass lid
 * (Box) or a cabinet top (All round, when there is room above the glass), and the shelves inside the glass.
 */
export function outlineSlabs(u: SceneUnitShape, glass: GlassStyle): Slab[] {
  const [W, H, D, B] = [u.widthMm, u.heightMm, u.depthMm, Math.min(u.baseHeightMm, u.heightMm)]
  if (!hasOutline(u, glass) || !(W > 0 && H > 0 && D > 0)) return []
  const G = Math.max(0, Math.min(u.glassHeightMm, H - B))
  // Task D.17: an L moves every edge in by the same amount (the larger of the two the others take off).
  const shape = (w: number, d: number) => (u.topShape === 'LShape' ? lOutline(u, Math.max(W - w, D - d) / 2) : outlineOf(u.topShape, w, d))
  const out: Slab[] = []
  const slab = (part: UnitPart, outline: Point[], bottom: number, height: number, hole?: Point[]) => {
    if (height > 0) out.push({ part, outline, bottom, height, ...(hole ? { hole } : {}) })
  }
  slab('cabinet', shape(W, D), 0, B)
  slab('deck', shape(W - 2, D - 2), B, 2)
  if (G > 0) {
    const glassTop = B + G
    slab('glass', shape(W, D), B, G, shape(W - 2 * GLASS, D - 2 * GLASS))
    if (glass === 'Box' || H - glassTop <= PANEL) slab('glass', shape(W, D), glassTop, GLASS)
    else slab('cabinet', shape(W, D), glassTop, H - glassTop)
  }
  realShelves(u).forEach((h, i) => {
    const outline = shape(W - 2 * GLASS - 4, D - 2 * GLASS - 40)
    const deep = lookAt(u, i + 1)?.depthMm
    slab('shelf', deep ? cutFront(outline, Math.min(...outline.map((p) => p.y)) + deep) : outline, B + h - SHELF / 2, SHELF)
  })
  return out
}

/** Task D.16: the shape a unit keeps when saved (DesignLayout.SavedShape): a counter's outline only while free-standing; Oval (task D.17: and L) for counters only. */
export function savedShape(shape: TopShape, glass: GlassStyle, freeStanding: boolean): TopShape {
  if (isWallType(glass)) return shape === 'Oval' || shape === 'LShape' ? 'Flat' : shape
  return freeStanding && isOutline(shape) ? shape : 'Flat'
}

/** Task D.18 (DesignLayout.PanelGrid): flutes or panels across a stretch, as close to the chosen width as fit; panels about twice as tall as wide. */
export function panelGrid(style: 'None' | 'Fluted' | 'Panelled', widthMm: number, heightMm: number, sizeMm: number): { columns: number; rows: number } {
  if (style === 'None' || sizeMm <= 0 || widthMm <= 0) return { columns: 0, rows: 0 }
  return { columns: Math.max(1, Math.round(widthMm / sizeMm)), rows: style === 'Panelled' ? Math.max(1, Math.round(heightMm / (2 * sizeMm))) : 1 }
}

/** Task D.20: at most this many units cast real light, so an iPad keeps its speed; the rest keep only their glow strips. */
export const MAX_UNIT_LIGHTS = 16

/**
 * Task D.20: where a lit unit's one warm light sits, in metres in the unit's own frame, and how far it reaches. Wall-type
 * units: halfway up the opening, just behind the glass, so it lights the props' fronts; counters and towers: under the lid.
 */
export function unitLight(u: SceneUnitShape, glass: GlassStyle): { position: [number, number, number]; distance: number } | null {
  if (!(u.widthMm > 0 && u.heightMm > 0 && u.depthMm > 0)) return null
  const [W, H, D] = [u.widthMm, u.heightMm, u.depthMm]
  const B = Math.min(u.baseHeightMm, H)
  // Task K.2: halfway up the levels that are lit (all of them without looks of their own).
  const edges = [B, ...realShelves(u).map((h) => B + h), H]
  const lit = edges.slice(1).flatMap((_, i) => (litAt(u, i) ? [i] : []))
  if (!lit.length) return null
  const G = Math.max(0, Math.min(u.glassHeightMm, H - B))
  const y = isWallType(glass) ? (edges[lit[0]!]! + edges[lit.at(-1)! + 1]!) / 2 : G > 0 ? B + G - 40 : B + 300
  const z = isWallType(glass) ? D / 2 - GLASS - 80 : 0
  return { position: [0, y * M, z * M], distance: Math.max(W, H - B, D) * 1.2 * M }
}

/** Task D.21: a top spotlight in mm in the unit's own frame (y up from the unit's bottom, z to the front); see {@link unitSpot}. */
export interface UnitSpot {
  /** Centre of the lamp's face, at the top of the opening. */
  lamp: [number, number, number]
  lampRadius: number
  /** The deck the light falls on, and the cone's radius there. */
  floorY: number
  coneRadius: number
  /** The bright pool on the back panel: centre height, size and the panel's front face. */
  pool: { y: number; width: number; height: number; z: number }
  /** Task K.2b: a niche or one box of a niche counter: its opening. The light then washes its whole back, without a pool or a cone. */
  wash?: Point[]
}

/**
 * Task D.21: one spotlight in the middle of the top of a wall-type unit's opening (or of its cut-out hole or hexagon),
 * halfway between the back panel and the glass, shining down on the deck; null when off or the unit has no opening.
 */
export function unitSpot(u: SceneUnitShape, glass: GlassStyle): UnitSpot | null {
  if (!u.topSpotlight || !isWallType(glass) || !(u.widthMm > 0 && u.heightMm > 0 && u.depthMm > 0)) return null
  const hexHalf = (u.widthMm / 2 - PANEL) / 2 // a flat-topped hexagon is half as wide at its top and bottom
  const o = u.topShape === 'Hexagon' ? (hexHalf > 0 ? { x1: hexHalf, y0: PANEL, y1: u.heightMm - PANEL } : null) : openingOf(u, glass)
  if (!o || o.y1 - o.y0 < 50) return null
  const hole = holeOf(u, glass)
  const [bottom, top] = hole.length ? [Math.min(...hole.map((p) => p.y)), Math.max(...hole.map((p) => p.y))] : [o.y0, o.y1]
  const back = -u.depthMm / 2 + PANEL
  const front = u.depthMm / 2 - GLASS - PANEL
  const inside = Math.max(front - back, 40)
  const z = back + inside / 2
  const coneRadius = Math.min(o.x1, inside / 2) * 0.85
  const tall = top - bottom
  if (isNiche(u, glass)) {
    const body = nicheBody(u, glass)
    const wash = body?.inner ?? hexInner(u)
    const ys = wash.map((p) => p.y)
    const [low, high] = [Math.min(...ys), Math.max(...ys)]
    return { lamp: [0, high, z], lampRadius: 22, floorY: body?.floor.y ?? low, coneRadius: u.widthMm / 2, pool: { y: (low + high) / 2, width: u.widthMm, height: high - low, z: back + 1 }, wash }
  }
  return {
    lamp: [0, top, z],
    lampRadius: Math.min(40, Math.max(15, coneRadius / 5)),
    floorY: bottom,
    coneRadius,
    pool: { y: top - tall * 0.4, width: Math.min(2 * o.x1 * 0.8, tall * 0.9), height: tall * 0.8, z: back + 1 },
  }
}

/** Task K.5: a niche counter has a lamp in every box, all the same soft wash; anything else its one spotlight. */
export function unitSpots(u: SceneUnitShape, glass: GlassStyle): UnitSpot[] {
  const one = unitSpot(u, glass)
  if (!one || !isBoxCase(u, glass)) return one ? [one] : []
  return nicheBoxes(u, glass).map(({ x0, x1, y0, y1 }) => ({
    lamp: [(x0 + x1) / 2, y1, one.lamp[2]], lampRadius: 22, floorY: y0, coneRadius: (x1 - x0) / 2,
    pool: { y: (y0 + y1) / 2, width: x1 - x0, height: y1 - y0, z: one.pool.z },
    wash: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }],
  }))
}
