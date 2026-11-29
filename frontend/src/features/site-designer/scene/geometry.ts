// Shapes for the 3D view (task D.4, docs/06 §6), generated from the mm numbers. Plain functions, no Three.js, so they
// can be tested. Sizes go in as mm and come out in metres (1 scene unit = 1 m).
//
// Plan axes (plan.ts): x to the right, y down the screen = into the room. Scene axes: x the same, z = plan y, y up.

import type { GlassStyle } from '../../design-library/designLibraryApi'
import type { TopShape } from '../siteDesignsApi'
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

/** What each box of a unit is painted with: "back" is the back panel (where a backdrop picture goes), "deck" the lining on top of the base. */
export type UnitPart = 'cabinet' | 'back' | 'deck' | 'shelf' | 'glass' | 'board' | 'pillar'

export interface PartBox {
  part: UnitPart
  /** Centre in metres in the unit's own frame: x across the width, y up from the floor, z to the front. */
  position: [number, number, number]
  size: [number, number, number]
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
  const box = (part: UnitPart, x: number, y: number, z: number, w: number, h: number, d: number) => {
    if (w > 0 && h > 0 && d > 0) out.push({ part, position: [x * M, y * M, z * M], size: [w * M, h * M, d * M] })
  }
  const wallType = glass === 'Front' || glass === 'None'
  const glassTop = B + G

  if (B > 0) box('cabinet', 0, B / 2, 0, W, B, D)
  box('deck', 0, B + 1, 0, W - 2, 2, D - 2)

  if (wallType) {
    box('back', 0, (B + H) / 2, -D / 2 + PANEL / 2, W, H - B, PANEL)
    box('cabinet', -W / 2 + PANEL / 2, (B + H) / 2, PANEL / 2, PANEL, H - B, D - PANEL)
    box('cabinet', W / 2 - PANEL / 2, (B + H) / 2, PANEL / 2, PANEL, H - B, D - PANEL)
    if (G > 0 && H - glassTop > PANEL) box('cabinet', 0, (glassTop + H) / 2, PANEL / 2, W - 2 * PANEL, H - glassTop, D - PANEL)
    else box('cabinet', 0, H - PANEL / 2, PANEL / 2, W - 2 * PANEL, PANEL, D - PANEL)
    if (G > 0 && glass === 'Front') box('glass', 0, B + G / 2, D / 2 - GLASS / 2, W - 2 * PANEL, G, GLASS)
  } else if (G > 0) {
    box('glass', 0, B + G / 2, D / 2 - GLASS / 2, W, G, GLASS)
    box('glass', 0, B + G / 2, -D / 2 + GLASS / 2, W, G, GLASS)
    box('glass', -W / 2 + GLASS / 2, B + G / 2, 0, GLASS, G, D - 2 * GLASS)
    box('glass', W / 2 - GLASS / 2, B + G / 2, 0, GLASS, G, D - 2 * GLASS)
    if (glass === 'Box' || H - glassTop <= PANEL) box('glass', 0, glassTop + GLASS / 2, 0, W, GLASS, D)
    else box('cabinet', 0, (glassTop + H) / 2, 0, W, H - glassTop, D)
  }

  const inner = wallType ? W - 2 * PANEL : W - 2 * GLASS
  for (const h of u.shelfHeights) {
    if (h > 0 && B + h < H) box('shelf', 0, B + h, wallType ? PANEL / 2 : 0, inner - 4, SHELF, D - (wallType ? PANEL : 2 * GLASS) - 40)
  }

  const [L, BW] = [u.boardLengthMm ?? 0, u.boardWidthMm ?? 0]
  for (const x of boardCentres(u, glass)) {
    if (wallType) box('board', x, B + BW / 2, -D / 2 + PANEL + BOARD / 2, L, BW, BOARD)
    else box('board', x, B + 2 + BOARD / 2, 0, L, BOARD, Math.min(BW, D - 2 * GLASS))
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
  if (!u.topShape || u.topShape === 'Flat' || !isWallType(glass)) return null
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
