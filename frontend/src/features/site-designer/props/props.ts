// Props on units (task D.5, docs/06 §3 step 6). Plain functions, no Three.js, so they can be tested.
//
// Decided 27 Nov 2026 with the owner: a unit's levels are the deck, each shelf and each board; one prop kind per level
// (single pieces swapped to another prop are the exception); auto-fill spreads a count evenly on one level; the suggested
// count is the prop's "Default per unit", else the most that fit; props that do not fit are warnings only.
//
// Positions are mm in the unit's own frame: x across the width from the unit's centre, z to the front, y up from the floor.

import type { DesignProp, GlassStyle } from '../../design-library/designLibraryApi'
import type { SiteDesignValues } from '../siteDesignSchema'
import { mm, tracePlan } from '../plan/plan'
import { BACK_PANEL_MM, BOARD, boardCentres, RAIL_D, railHeights, deckDepthRange, DEFAULT_ARM_MM, GLASS, halfFootprint, hasOutline, hexHalfWidthAt, innerWidth, isBoxCase, isWallType, lArms, lookAt, M, MAX_NICHES, NICHE_FRAME, nicheBody, nicheBoxes, nicheCells, outlineBox, PANEL, placeFreeUnit, placeWallUnit, SHELF, slopeOf, slopeRise, turnAbout, wholeTurn, type ArmArea, type DeckSlope, type SceneUnitShape, type Turn } from '../scene/geometry'
import type { SceneShop, SceneUnit } from '../scene/look'
import { baseLevels, type SceneBase } from '../scene/bases'
import type { GroupHit } from '../scene/drag'

export interface PiecePosition {
  x: number
  z: number
  /** Task K.3: whole degrees 0-359, clockwise seen from above, about its own centre; missing = 0. */
  turn?: number
  /** Task K.3: standing on a step this high (mm); missing = 0. */
  raiseMm?: number
}

/** Props of one kind on one level. positions null = Auto (worked out by arrange). */
export interface Placement {
  id: number | null
  propId: number
  /** 0 = the deck, 1… = shelf number from the bottom (0 when on a board). */
  shelf: number
  /** 0 = not on a board, 1… = board number. */
  board: number
  quantity: number
  positions: PiecePosition[] | null
  bodyColourId: number | null
  metalColourId: number | null
  /** Task E.8c: 1… = on the top of that base or sub-base (shelf and board 0); 0 or missing = not on a base. */
  onBase?: number
  /** Task E.7: the spacing across the level (Auto only); blank = automatic. */
  marginLeftMm?: number | null
  marginRightMm?: number | null
  gapMm?: number | null
}

/** Task E.7 (DesignLayout.Spacing): mm across a level; each null = automatic. */
export interface Spacing {
  marginLeftMm?: number | null
  marginRightMm?: number | null
  gapMm?: number | null
}

const isSpaced = (s: Spacing | undefined) => s != null && (s.marginLeftMm != null || s.marginRightMm != null || s.gapMm != null)

/** The flat area a level offers: x and z ranges in the unit's frame, the height it stands at and the free height above. */
export interface Level {
  shelf: number
  board: number
  label: string
  x0: number
  x1: number
  z0: number
  z1: number
  /** mm from the floor to the surface. */
  y: number
  /** mm free above the surface (Infinity on an open counter); on a sloped deck, above its highest point. */
  clear: number
  /** Task D.15: the deck's slope or steps (boards on a tilted deck share it); missing = flat. */
  slope?: DeckSlope | null
  /** Task D.17: on an L counter, arm 2's area of the same level (x0–z1 is arm 1's); its props face outwards. */
  arm2?: ArmArea | null
  /** Task E.7: a Dikko board's row: its props hang on the rails in one line against the back. */
  hang?: boolean
  /** Task E.8c: the top of that base or sub-base. */
  onBase?: number
  /** Task F.36: that base stands on this shelf (missing = on the deck). */
  onShelf?: number
  /** Task K.3: the base is turned: x0 to z1 are before that turn. */
  turned?: Turn
}

/** A level named in a warning: "Base 1 on shelf 2", else its label. */
export const onLevel = (l: Pick<Level, 'label' | 'onShelf'>) => `${l.label}${l.onShelf ? ` on shelf ${l.onShelf}` : ''}`

/** Task D.15: the surface's height above the level's own y at z (0 on a flat level). */
export const riseAt = (l: Level, z: number) => slopeRise(l.slope, z)

export interface PropSize {
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
}

/** Task E.7: a Dikko board's starting rows (mm above the deck): on the 50 mm rails, room for a 30 cm neck between them. */
export const [FIRST_ROW_MM, ROW_GAP_MM, MAX_ROWS] = [150, 350, 12]

/** Task E.7: n row heights from the first one, the same gap apart. */
export const evenRows = (n: number, first: number, gap: number) => Array.from({ length: n }, (_, k) => first + k * gap)

type LevelRef = { shelf: number; board: number; onBase?: number }

export const levelKey = (p: LevelRef) => (p.onBase ? `a${p.onBase}` : p.board > 0 ? `b${p.board}` : `s${p.shelf}`)

export const levelLabel = (p: LevelRef) => (p.onBase ? `Base ${p.onBase}` : p.board > 0 ? `Board ${p.board}` : p.shelf > 0 ? `Shelf ${p.shelf}` : 'Deck')

/** Every level of a unit: its own (unitLevels), then the top of each base and sub-base (task E.8c). */
export function levelsOf(u: SceneUnitShape & { bases?: SceneBase[] }, glass: GlassStyle): Level[] {
  const own = unitLevels(u, glass)
  return u.bases?.length ? [...own, ...baseLevels(u, glass, u.bases)] : own
}

/**
 * The levels of a unit, lowest first: the deck (top of the base), each shelf, then each board. Boards on wall-type units
 * stand against the back, so their props stand on the deck in front of the board, across the board's length (a shortcut:
 * they share the deck's area); boards on counters lie on the deck and their props stand on the board.
 */
export function unitLevels(u: SceneUnitShape, glass: GlassStyle): Level[] {
  const levels = plainLevels(u, glass)
  // Task K.2 (DesignLayout.Levels): a shallower shelf ends sooner; a standing panel takes the first 30 mm at the back.
  return !u.shelfLooks?.length ? levels : levels.map((l) => {
    const own = l.board === 0 ? lookAt(u, l.shelf) : undefined
    if (!own) return l
    const z1 = own.depthMm && l.shelf > 0 ? Math.min(l.z1, l.z0 + own.depthMm) : l.z1
    return { ...l, z0: own.backPanel === 'None' ? l.z0 : Math.min(z1, l.z0 + BACK_PANEL_MM), z1 }
  })
}

function plainLevels(u: SceneUnitShape, glass: GlassStyle): Level[] {
  const [W, H, D, B] = [u.widthMm, u.heightMm, u.depthMm, Math.min(u.baseHeightMm, u.heightMm)]
  if (!(W > 0 && H > 0 && D > 0)) return []
  const wall = isWallType(glass)
  const G = Math.max(0, Math.min(u.glassHeightMm, H - B))
  const inner = innerWidth(u, glass)
  // The inside top: under the canopy or lid, or open above.
  const top = G > 0 ? B + G : wall ? H - PANEL : Infinity
  // Task E.6 (DesignLayout.Levels): a niche panel's rows are its levels (row 1 = Deck); a row's props spread across the panel so
  // that one per opening stands in its middle. shortcut: no boards in niches; per-opening levels if fewer props than openings matter.
  const cells = nicheCells(u, glass)
  if (isBoxCase(u, glass)) {
    // Task K.5: each box is a level of its own.
    const front = D / 2 - (G > 0 ? GLASS : 0)
    return nicheBoxes(u, glass).sort((a, b) => a.shelf - b.shelf).map((c): Level => ({
      shelf: c.shelf, board: 0, label: `Box ${c.no}`, x0: c.x0, x1: c.x1, z0: -D / 2 + PANEL, z1: front, y: c.y0 + (u.fromFloorMm ?? 0), clear: c.y1 - c.y0, slope: null,
    }))
  }
  if (cells.length) {
    const across = Math.min(MAX_NICHES, Math.max(1, Math.floor(u.nichesAcross ?? 1)))
    const half = (W - NICHE_FRAME) / 2
    const front = D / 2 - (G > 0 ? GLASS : 0)
    return cells.filter((_, i) => i % across === 0).map((c, r): Level => ({
      shelf: r, board: 0, label: levelLabel({ shelf: r, board: 0 }), x0: -half, x1: half, z0: -D / 2 + PANEL, z1: front, y: c.y0 + (u.fromFloorMm ?? 0), clear: c.y1 - c.y0, slope: null,
    }))
  }
  const shelfTops = u.shelfHeights.filter((h) => h > 0 && B + h < H).map((h) => B + h)
  const ceiling = (y: number) => Math.min(top, ...shelfTops.map((s) => s - SHELF / 2).filter((s) => s > y)) - y

  const deckY = B + 2
  const [dz0, dz1] = deckDepthRange(u, glass)
  const slope = slopeOf(u, glass, dz1, dz0)
  const lower = slope?.rise ?? 0 // the back of a sloped deck has less room
  const deck: Level = { shelf: 0, board: 0, label: 'Deck', x0: -inner / 2, x1: inner / 2, z0: dz0, z1: dz1, y: deckY, clear: ceiling(deckY) - lower, slope }

  // Task E.7 (DesignLayout.Levels): on a Dikko board the shelf heights are rows: no shelf, the props hang on the rails at the back.
  const rows = railHeights(u, glass).length > 0
  const shelves = rows
    ? shelfTops.map((s, i): Level => ({ shelf: i + 1, board: 0, label: `Row ${i + 1}`, x0: deck.x0, x1: deck.x1, z0: -D / 2 + PANEL + RAIL_D, z1: dz1, y: s, clear: (shelfTops[i + 1] ?? top) - s, hang: true })) // no shelf: up to the next row
    : shelfTops.map((s, i): Level => {
    const depth = D - (wall ? PANEL : 2 * GLASS) - 40
    const zc = wall ? PANEL / 2 : 0
    const y = s + SHELF / 2
    return { shelf: i + 1, board: 0, label: `Shelf ${i + 1}`, x0: -(inner - 4) / 2, x1: (inner - 4) / 2, z0: zc - depth / 2, z1: zc + depth / 2, y, clear: ceiling(y) }
  })

  const [L, BW] = [u.boardLengthMm ?? 0, u.boardWidthMm ?? 0]
  const boards = boardCentres(u, glass).map((x, k): Level => {
    if (wall) return { ...deck, shelf: 0, board: k + 1, label: `Board ${k + 1}`, x0: x - L / 2, x1: x + L / 2, z0: -D / 2 + PANEL + BOARD }
    const d = Math.min(BW, D - 2 * GLASS)
    const y = deckY + BOARD
    return { shelf: 0, board: k + 1, label: `Board ${k + 1}`, x0: x - L / 2, x1: x + L / 2, z0: -d / 2, z1: d / 2, y, clear: ceiling(y) - lower, slope }
  })
  // Task D.11: a hexagon's levels are as wide as its inside at their height (its deck is its bottom panel); a hanging unit's sit higher.
  // Task D.16: a round, oval or hexagon counter's levels stay inside its outline (the largest box in it).
  const hexagon = wall && u.topShape === 'Hexagon'
  const box = outlineBox(u, glass) ?? { x: Infinity, z: Infinity }
  if (hasOutline(u, glass) && u.topShape === 'LShape') return [deck, ...shelves, ...boards].map((l) => inArms(u, l))
  const niche = nicheBody(u, glass) // task K.2b: on its frame, or on the flat floor in a round one
  if (niche) return [{ ...deck, x0: -niche.floor.half, x1: niche.floor.half, y: niche.floor.y + (u.fromFloorMm ?? 0), clear: Math.max(...niche.inner.map((p) => p.y)) - niche.floor.y - lower }]
  return [deck, ...shelves, ...boards].map((l) => {
    const y = hexagon ? Math.max(l.y, PANEL) : l.y
    const half = Math.min(box.x, hexagon ? hexHalfWidthAt(u, y) : Infinity)
    const x0 = Math.max(l.x0, -half)
    const z0 = Math.max(l.z0, -box.z)
    return { ...l, x0, x1: Math.max(x0, Math.min(l.x1, half)), z0, z1: Math.max(z0, Math.min(l.z1, box.z)), y: y + (u.fromFloorMm ?? 0) }
  })
}

/**
 * Task D.17 (DesignLayout.InArms): a level of an L counter: the deck and shelves (shelves 20 mm in from the glass) cover both
 * arms; boards lie across arm 1, in its middle.
 */
function inArms(u: SceneUnitShape, l: Level): Level {
  const a1 = u.arm1DepthMm ?? DEFAULT_ARM_MM
  if (l.board > 0) {
    const [zc, half] = [u.depthMm / 2 - a1 / 2, Math.min(l.z1 - l.z0, a1 - 2 * GLASS) / 2]
    return { ...l, z0: zc - half, z1: zc + half }
  }
  const { arm1, arm2 } = lArms(u, l.shelf > 0 ? GLASS + 20 : GLASS)
  return { ...l, ...arm1, arm2 }
}

/** Task D.17: arm 2 seen as a level of its own: across = along the arm (z), to the front = towards its outer side. */
const armLevel = (l: Level, a: ArmArea): Level =>
  ({ ...l, x0: a.z0, x1: a.z1, z0: a.facing < 0 ? -a.x1 : a.x0, z1: a.facing < 0 ? -a.x0 : a.x1, slope: null, arm2: null })

/** How many pieces go across and how many rows deep fit on a level (at least 0). A stepped deck takes one row a step. */
function grid(level: Level, prop: PropSize, spacing?: Spacing) {
  const [L, D] = [prop.lengthMm || 1, prop.widthMm || 1]
  const steps = level.slope && level.slope.steps > 1 ? level.slope.steps : 0
  const depth = level.z1 - level.z0
  const { x0, width } = span(level, spacing)
  const gap = spacing?.gapMm ?? 0
  const deep = level.hang ? (D <= depth ? 1 : 0) : steps ? (D <= depth / steps ? steps : 0) : Math.max(0, Math.floor(depth / D))
  return { across: Math.max(0, Math.floor((width + gap) / (L + gap))), deep, x0, width }
}

/** Task E.7: the part of a level left between the typed margins. */
function span(level: Level, spacing?: Spacing) {
  const x0 = level.x0 + (spacing?.marginLeftMm ?? 0)
  return { x0, width: Math.max(0, level.x1 - (spacing?.marginRightMm ?? 0) - x0) }
}

/**
 * Task E.7 (DesignLayout.Across): the x of each of n props in a row. No spacing typed: evenly, with half a gap at each end (as
 * before); a gap typed: that gap, the group centred between the margins; margins only: from margin to margin.
 */
export function across(x0: number, width: number, length: number, spacing: Spacing | undefined, n: number): number[] {
  const at = (i: number) => {
    if (!isSpaced(spacing) || n === 1) return x0 + ((i + 0.5) * width) / n
    if (spacing!.gapMm != null) return x0 + (width - (n * length + (n - 1) * spacing!.gapMm)) / 2 + length / 2 + i * (length + spacing!.gapMm)
    return x0 + length / 2 + (i * (width - length)) / (n - 1)
  }
  return Array.from({ length: n }, (_, i) => Math.round(at(i)))
}

/** The most pieces that fit on a level side by side and in rows going back (0 when the prop is too tall). */
export function maxFit(level: Level, prop: PropSize, spacing?: Spacing): number {
  if ((prop.heightMm ?? 0) > level.clear) return 0
  const g = grid(level, prop, level.arm2 ? undefined : spacing)
  return g.across * g.deep + (level.arm2 ? maxFit(armLevel(level, level.arm2), prop) : 0)
}

/** One tidy row across the level, half a piece apart (both arms of an L); 0 when it does not fit. */
export function oneRow(level: Level, prop: PropSize): number {
  if ((prop.heightMm ?? 0) > level.clear) return 0
  const g = grid(level, prop, { gapMm: (prop.lengthMm || 1) / 2 })
  return (g.deep > 0 ? g.across : 0) + (level.arm2 ? oneRow(armLevel(level, level.arm2), prop) : 0)
}

/**
 * The count Fill suggests: the prop's default per unit, else one tidy row, never more than fit (0 = no room). Owner, 21 Dec
 * 2026: newly uploaded props have no default, and "the most that fit" packed a shelf solid (88 busts). Task F.16: pass the
 * level's free stretch (beside trays, bases, boards), so Fill never offers a count the guard refuses.
 */
export const suggestedCount = (level: Level, prop: PropSize & { defaultPerUnit: number | null }) =>
  Math.min(prop.defaultPerUnit ?? oneRow(level, prop), maxFit(level, prop))

/**
 * An even arrangement: as few rows as needed (front row first), each row's pieces spaced evenly across the level.
 * When there are more pieces than fit, the rows go on getting fuller (the warning tells the salesperson). Task D.17
 * (DesignLayout.Arrange): on an L, the pieces are shared between the arms by how many fit in each.
 */
export function arrange(level: Level, prop: PropSize, quantity: number, spacing?: Spacing): PiecePosition[] {
  if (quantity <= 0) return []
  const turned = level.turned // task K.3: laid out on the base as if it was not turned, then turned with it
  if (turned) return arrange({ ...level, turned: undefined }, prop, quantity, spacing).map((q) => { const at = turnAbout(turned, q.x, q.z); return { x: Math.round(at.x), z: Math.round(at.z), turn: turned.degrees } })
  const arm = level.arm2
  if (arm) {
    const side = armLevel(level, arm)
    const one = { ...level, arm2: null }
    const [fit1, fit2] = [fits(one, prop), fits(side, prop)]
    const [area1, area2] = [(level.x1 - level.x0) * (level.z1 - level.z0), (arm.x1 - arm.x0) * (arm.z1 - arm.z0)]
    const share = fit1 + fit2 > 0 ? fit1 / (fit1 + fit2) : area1 + area2 > 0 ? area1 / (area1 + area2) : 1
    const first = Math.round(quantity * share)
    return [...arrange(one, prop, first), ...arrange(side, prop, quantity - first).map((q) => ({ x: arm.facing * q.z, z: q.x }))]
  }
  const g = grid(level, prop, spacing)
  const L = prop.lengthMm || 1
  // Task E.7: a Dikko row is one line on the rails, pressed to the back.
  if (level.hang) return across(g.x0, g.width, L, spacing, quantity).map((x) => ({ x, z: Math.round(level.z0 + (prop.widthMm || 1) / 2) }))
  const rows = level.slope && level.slope.steps > 1
    ? Math.min(level.slope.steps, quantity) // task D.15: one row on each step
    : Math.max(1, Math.min(Math.max(1, g.deep), Math.ceil(quantity / Math.max(1, g.across))))
  const depth = level.z1 - level.z0
  const out: PiecePosition[] = []
  for (let r = 0; r < rows; r++) {
    const inRow = Math.floor(quantity / rows) + (r < quantity % rows ? 1 : 0)
    const z = Math.round(level.z1 - ((r + 0.5) * depth) / rows)
    for (const x of across(g.x0, g.width, L, spacing, inRow)) out.push({ x, z })
  }
  return out
}

/** Task D.17: pieces that fit on one area, whatever their height (DesignLayout.Fits). */
const fits = (level: Level, prop: PropSize) => {
  const g = grid(level, prop)
  return g.across * g.deep
}

/** Task D.17: true when a piece stands on arm 2 of an L counter's level (behind arm 1). */
export const onArm2 = (level: Level, q: PiecePosition) => !!level.arm2 && q.z < level.z0

/** Where every piece of a placement stands (Manual: as stored; Auto: arranged). Empty when its level is gone. */
export function piecesOf(p: Placement, levels: Level[], prop: PropSize | undefined): PiecePosition[] {
  const level = levels.find((l) => levelKey(l) === levelKey(p))
  if (!level) return []
  return p.positions ?? (prop ? arrange(level, prop, p.quantity, level.arm2 ? undefined : p) : [])
}

/** Task F.14: an outer box seen from above, mm in the unit frame. */
export interface Box {
  x0: number
  x1: number
  z0: number
  z1: number
}

/** Task F.14: where a group goes on its level: packed to a side or the middle, or spread across (as before). */
export const PLACES = ['Left', 'Centre', 'Right', 'Spread'] as const
export type Place = (typeof PLACES)[number]

/** The box round pieces of one size (length across, width front to back); null when there are none. */
export function boxOf(pieces: PiecePosition[], lengthMm: number, widthMm: number): Box | null {
  if (!pieces.length) return null
  const half = pieces.map((q) => halfFootprint(lengthMm, widthMm, q.turn))
  return { x0: Math.min(...pieces.map((q, i) => q.x - half[i]!.x)), x1: Math.max(...pieces.map((q, i) => q.x + half[i]!.x)), z0: Math.min(...pieces.map((q, i) => q.z - half[i]!.z)), z1: Math.max(...pieces.map((q, i) => q.z + half[i]!.z)) }
}

/** Task K.3 (DesignLayout.Inside): how far (mm) a piece this big stands past the edge of its level; 0 or less = inside. */
export function overhang(level: Level, q: PiecePosition, lengthMm: number, widthMm: number): number {
  const at = level.turned ? turnAbout(level.turned, q.x, q.z, true) : q
  const past = (a: Box, degrees: number) => {
    const h = halfFootprint(lengthMm, widthMm, degrees)
    return Math.max(a.x0 - at.x + h.x, at.x + h.x - a.x1, a.z0 - at.z + h.z, at.z + h.z - a.z1)
  }
  const degrees = (q.turn ?? 0) - (level.turned?.degrees ?? 0)
  // Task D.17: a piece on an L's arm 2 stands turned, so its length runs along z.
  return Math.min(past(level, degrees), level.arm2 ? past(level.arm2, degrees + 90) : Infinity)
}

/** Task F.14: the Place a group is at now (within 1 mm); null = moved by hand. Spread when it is spread (nothing typed). */
export function placeOf(level: Box, box: Box | null, spread: boolean): Place | null {
  if (spread) return 'Spread'
  if (!box) return null
  const near = (a: number, b: number) => Math.abs(a - b) <= 1
  if (near(box.x0 + box.x1, level.x0 + level.x1) && near(box.z0 + box.z1, level.z0 + level.z1)) return 'Centre'
  return near(box.x0, level.x0) ? 'Left' : near(box.x1, level.x1) ? 'Right' : null
}

/** Task F.14: the pieces moved by dx (to the right) and dz (to the front), mm. */
export const shiftPieces = (pieces: PiecePosition[], dx: number, dz: number) => pieces.map((q) => ({ ...q, x: Math.round(q.x + dx), z: Math.round(q.z + dz) }))

/**
 * Task F.14: props placed Left, Right or Centre (Centre also in the middle front to back) keep their even arrangement, moved as
 * one block, and become placed by hand; Spread (null) arranges them evenly again.
 */
export function placeProps(level: Level, pieces: PiecePosition[], prop: PropSize, place: Place): PiecePosition[] | null {
  if (level.turned && place !== 'Spread') { // task K.3: on the base as if it was not turned
    const [t, back] = [level.turned, { ...level, turned: undefined }]
    const spin = (q: PiecePosition, undo: boolean) => { const at = turnAbout(t, q.x, q.z, undo); return { ...q, x: Math.round(at.x), z: Math.round(at.z), turn: wholeTurn((q.turn ?? 0) + (undo ? -t.degrees : t.degrees)) } }
    return placeProps(back, pieces.map((q) => spin(q, true)), prop, place)?.map((q) => spin(q, false)) ?? null
  }
  const box = boxOf(pieces, prop.lengthMm ?? 0, prop.widthMm ?? 0)
  if (place === 'Spread' || !box) return null
  const dx = place === 'Left' ? level.x0 - box.x0 : place === 'Right' ? level.x1 - box.x1 : (level.x0 + level.x1 - box.x0 - box.x1) / 2
  return shiftPieces(pieces, dx, place === 'Centre' ? (level.z0 + level.z1 - box.z0 - box.z1) / 2 : 0)
}

/** In every warning about a thing whose level is no longer there: the stick-out guard keeps such things (task F.36), Save waits until they are moved. */
export const GONE = 'not on this unit any more'

/** Warnings for one placement: its level is gone, the prop is too tall, there are more than fit, or a piece stands off the level. */
export function fitWarnings(p: Placement, levels: Level[], prop: PropSize | undefined): string[] {
  const level = levels.find((l) => levelKey(l) === levelKey(p))
  if (!level) return [p.onBase ? `The props on base ${p.onBase} are ${GONE}: move that base first.` : `${levelLabel(p)} is ${GONE}: move or remove these props.`]
  if (!prop) return []
  const out: string[] = []
  const step = Math.max(0, ...(p.positions ?? []).map((q) => q.raiseMm ?? 0))
  if ((prop.heightMm ?? 0) + step > level.clear) out.push(`Too tall for ${onLevel(level)}: ${(prop.heightMm ?? 0) + step} mm${step ? ' with its step' : ''}, room for ${Math.max(0, Math.floor(level.clear))} mm.`)
  if (p.positions) {
    if (p.positions.some((q) => overhang(level, q, prop.lengthMm ?? 0, prop.widthMm ?? 0) > 1)) {
      out.push(`Some props stand off ${level.label}.`)
    }
  } else {
    const most = maxFit(level, prop, p)
    if (p.quantity > most && (prop.heightMm ?? 0) <= level.clear) out.push(`Does not fit: ${p.quantity} on ${level.label}, room for ${most}.`)
  }
  return out
}

export interface CountRow {
  propId: number
  bodyColourId: number | null
  metalColourId: number | null
  count: number
}

/** The live count: pieces grouped by prop and colours (D.7 makes one quotation line per row), most first. */
export function countProps(placements: Placement[]): CountRow[] {
  const rows = new Map<string, CountRow>()
  for (const p of placements) {
    const key = `${p.propId}|${p.bodyColourId ?? ''}|${p.metalColourId ?? ''}`
    const row = rows.get(key) ?? { propId: p.propId, bodyColourId: p.bodyColourId, metalColourId: p.metalColourId, count: 0 }
    row.count += p.quantity
    rows.set(key, row)
  }
  return [...rows.values()].sort((a, b) => b.count - a.count || a.propId - b.propId)
}

/** A piece in the scene: metres, turned about the vertical axis to face the unit's front. */
export interface ScenePiece {
  propId: number
  bodyColourId: number | null
  metalColourId: number | null
  position: [number, number, number]
  rotationY: number
  /** Task F.15: its unit, placement and piece number, for dragging it (or its row) in the editor's 3D view. */
  hit: GroupHit
}

/** The prop pieces of one unit standing at `at` (metres); units turn with their wall or angle, pieces face the unit's front. */
export function unitPieces(u: SceneUnit, at: { x: number; z: number; rotationY: number }, unit: GroupHit['unit'], glass: GlassStyle, props: (PropSize & { id: number })[]): ScenePiece[] {
  if (u.placements.length === 0) return []
  const levels = levelsOf(u, glass)
  const [c, s] = [Math.cos(at.rotationY), Math.sin(at.rotationY)]
  return u.placements.flatMap((p, placement) => {
    const level = levels.find((l) => levelKey(l) === levelKey(p))
    if (!level) return []
    return piecesOf(p, levels, props.find((x) => x.id === p.propId)).map((q, piece): ScenePiece => ({
      // Task D.17: pieces on an L's arm 2 face its outer side.
      propId: p.propId, bodyColourId: p.bodyColourId, metalColourId: p.metalColourId, rotationY: at.rotationY + (onArm2(level, q) ? (level.arm2!.facing * Math.PI) / 2 : 0) - ((q.turn ?? 0) * Math.PI) / 180,
      position: [at.x + (q.x * c + q.z * s) * M, (level.y + riseAt(level, q.z) + (q.raiseMm ?? 0)) * M, at.z + (-q.x * s + q.z * c) * M],
      hit: { unit, placement, piece, rotationY: at.rotationY },
    }))
  })
}

/** Every prop piece of the shop, placed in the scene. */
export function scenePieces(shop: SceneShop, unitTypes: { id: number; glass: GlassStyle }[], props: (PropSize & { id: number })[]): ScenePiece[] {
  const plan = tracePlan(shop.walls)
  const of = (u: SceneUnit, at: { x: number; z: number; rotationY: number }, unit: GroupHit['unit']) => unitPieces(u, at, unit, unitTypes.find((t) => t.id === u.unitTypeId)?.glass ?? 'Front', props)
  return [
    ...shop.walls.flatMap((w, i) => w.units.flatMap((u, j) => of(u, placeWallUnit(plan.points[i]!, plan.points[i + 1]!, u.fromLeftMm, u.widthMm, u.depthMm), `walls.${i}.units.${j}`))),
    ...shop.freeUnits.flatMap((u, j) => of(u, placeFreeUnit(u.xMm, u.yMm, u.rotationDegrees), `freeUnits.${j}`)),
  ]
}

/** Takes one piece out of a placement: it becomes Manual with the rest where they stand. Null when it was the last one. */
export function withoutPiece(p: Placement, pieces: PiecePosition[], index: number): Placement | null {
  if (p.quantity <= 1) return null
  const positions = pieces.filter((_, i) => i !== index)
  return { ...p, quantity: positions.length, positions }
}

/** A size that only says the prop's height ("H 22.8 cm", "23") reads in the person's unit (ShopDesignPdf VariantName). */
function variantName({ variantLabel, heightMm }: Pick<DesignProp, 'variantLabel' | 'heightMm'>): string {
  const said = Number(/^\s*(?:h\s*)?([\d.]+)\s*(?:mm|cm|inch|in|")?\s*$/i.exec(variantLabel)?.[1])
  return heightMm && [1, 10, 25.4].some((k) => Math.abs(said * k - heightMm) < 5) ? `H ${mm(heightMm)}` : variantLabel
}
/** "UVI neck bust · H 300 mm", in the unit the person chose. */
export const propName = (p: Pick<DesignProp, 'productName' | 'variantLabel' | 'heightMm'> | undefined) => (p ? `${p.productName} · ${variantName(p)}` : 'Prop no longer in the library')

export type UnitPath = `walls.${number}.units.${number}` | `freeUnits.${number}`

/** Every unit of the design as "W5 · Vessels (A)", with its form path. */
export function unitChoices(v: SiteDesignValues): { path: UnitPath; label: string }[] {
  const name = (u: { code?: string; name?: string }, j: number) => `${u.code ? `${u.code} · ` : ''}${u.name || `Unit ${j + 1}`}`
  return [
    ...(v.walls ?? []).flatMap((w, i) => (w.units ?? []).map((u, j) => ({ path: `walls.${i}.units.${j}` as UnitPath, label: `${name(u, j)} (${w.name || `Wall ${i + 1}`})` }))),
    ...(v.freeUnits ?? []).map((u, j) => ({ path: `freeUnits.${j}` as UnitPath, label: `${name(u, j)} (free-standing)` })),
  ]
}


// ----- Single pieces (moved, swapped or removed on the elevation) -----

/** A piece: which placement of the unit, and which of its pieces. */
export interface PieceRef {
  placement: number
  piece: number
}

type PropList = (PropSize & { id: number })[]
const sizeOf = (props: PropList, id: number) => props.find((x) => x.id === id)

/** The level a piece dropped at height y lands on: the highest deck or shelf at or just below it; the same height keeps its own level (boards). */
export function levelAt(levels: Level[], y: number, current: Level, x?: number): Level {
  const onTop = (l: Level) => !l.onBase || (x !== undefined && x >= l.x0 && x <= l.x1) // task E.8c: a base top only right above it
  const below = levels.filter((l) => l.board === 0 && onTop(l) && l.y <= y + 30).sort((a, b) => b.y - a.y)[0] ?? levels[0] ?? current
  return below.y === current.y ? current : below
}

/** Takes a piece out: its placement keeps the rest where they stand (Manual), or goes when it was the last one. */
export function removePiece(list: Placement[], levels: Level[], props: PropList, ref: PieceRef): Placement[] {
  const p = list[ref.placement]
  if (!p) return list
  const rest = withoutPiece(p, piecesOf(p, levels, sizeOf(props, p.propId)), ref.piece)
  return rest ? list.map((x, i) => (i === ref.placement ? rest : x)) : list.filter((_, i) => i !== ref.placement)
}

/** Adds a piece to a level: joins the props there with the same prop and colours, else is its own placement (a swapped or moved piece). */
export function addPiece(list: Placement[], levels: Level[], props: PropList, level: Level, piece: PiecePosition, like: Pick<Placement, 'propId' | 'bodyColourId' | 'metalColourId'>): Placement[] {
  const i = list.findIndex((p) => levelKey(p) === levelKey(level) && p.propId === like.propId && p.bodyColourId === like.bodyColourId && p.metalColourId === like.metalColourId)
  if (i >= 0) {
    const pieces = piecesOf(list[i]!, levels, sizeOf(props, like.propId))
    return list.map((x, k) => (k === i ? { ...x, quantity: pieces.length + 1, positions: [...pieces, piece] } : x))
  }
  const { propId, bodyColourId, metalColourId } = like // never its id: two rows with one id would be saved as one, and props lost
  return [...list, { id: null, propId, bodyColourId, metalColourId, shelf: level.shelf, board: level.board, onBase: level.onBase ?? 0, quantity: 1, positions: [piece] }]
}

/** Moves a piece to x (mm from the unit's centre) on a level: along its own level, or onto another one at the front. */
export function movePiece(list: Placement[], levels: Level[], props: PropList, ref: PieceRef, level: Level, x: number): Placement[] {
  const p = list[ref.placement]
  const pieces = p ? piecesOf(p, levels, sizeOf(props, p.propId)) : []
  const q = pieces[ref.piece]
  if (!p || !q) return list
  const at = Math.round(x)
  if (levelKey(level) === levelKey(p)) {
    return list.map((y, k) => (k === ref.placement ? { ...y, positions: pieces.map((r, i) => (i === ref.piece ? { ...r, x: at } : r)) } : y))
  }
  const w = sizeOf(props, p.propId)?.widthMm ?? 0
  const z = Math.round(level.hang ? level.z0 + w / 2 : level.z1 - w / 2)
  return addPiece(removePiece(list, levels, props, ref), levels, props, level, { x: at, z }, p)
}

/** Swaps one piece for another prop where it stands (a placement of one piece just changes its prop). */
export function swapPiece(list: Placement[], levels: Level[], props: PropList, ref: PieceRef, propId: number): Placement[] {
  const p = list[ref.placement]
  if (!p || p.propId === propId) return list
  if (p.quantity <= 1) return list.map((y, k) => (k === ref.placement ? { ...y, propId } : y))
  const q = piecesOf(p, levels, sizeOf(props, p.propId))[ref.piece]
  const level = levels.find((l) => levelKey(l) === levelKey(p))
  if (!q || !level) return list
  return addPiece(removePiece(list, levels, props, ref), levels, props, level, q, { ...p, propId })
}

/**
 * Task F.49: a whole row swapped for another prop: never more than fit; props placed by hand are spread evenly when the new
 * ones would touch each other or stand off the level, beside what else is there (`beside`: the margins of roomOn). No room at all: the count stays, and the stick-out check says why.
 */
export function swapRow(p: Placement, levels: Level[], prop: PropSize & { id: number }, beside: Spacing = {}): Placement {
  const next = { ...p, propId: prop.id }
  const level = levels.find((l) => levelKey(l) === levelKey(p))
  if (!level) return next
  if (p.positions) {
    const box = (q: PiecePosition) => {
      const half = halfFootprint(prop.lengthMm ?? 0, prop.widthMm ?? 0, (q.turn ?? 0) + (onArm2(level, q) ? 90 : 0))
      return { ...q, w: 2 * half.x, d: 2 * half.z }
    }
    const boxes = p.positions.map(box)
    const overlap = boxes.some((a, i) => boxes.slice(i + 1).some((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 1))
    if (!overlap && fitWarnings(next, levels, prop).length === 0) return next
  }
  const margins = p.positions ? beside : {}
  const room = maxFit(level, prop, { ...p, ...margins })
  return room === 0 ? next : { ...next, ...margins, positions: null, quantity: Math.min(p.positions?.length ?? p.quantity, room) }
}

/**
 * Task F.20: the Choose a prop list for one level. Active props that fit come first, grouped by prop type in the
 * master list's order (types not in it go under Other); props too tall for the level come last, lowest first.
 */
export function propChoices(level: Pick<Level, 'clear'>, props: DesignProp[], propTypes: { id: number; name: string }[]) {
  const active = props.filter((x) => x.isActive).sort((a, b) => propName(a).localeCompare(propName(b), undefined, { numeric: true }))
  const fits = (x: DesignProp) => (x.heightMm ?? 0) <= level.clear
  const groups = [...propTypes, { id: 0, name: 'Other' }]
    .map((t) => ({ name: t.name, props: active.filter((x) => fits(x) && (t.id ? x.propTypeId === t.id : !propTypes.some((p) => p.id === x.propTypeId))) }))
    .filter((g) => g.props.length > 0)
  const tooTall = active.filter((x) => !fits(x)).sort((a, b) => (a.heightMm ?? 0) - (b.heightMm ?? 0))
  return { groups, tooTall }
}
