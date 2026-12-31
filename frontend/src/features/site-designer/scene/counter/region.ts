import type { GlassStyle } from '../../../design-library/designLibraryApi'
import { unitLevels } from '../../props/props'
import type { BackPanel } from '../../siteDesignsApi'
import { shelfOf } from '../bases'
import type { GroupHit } from '../drag'
import type { OuterBox } from '../landing'
import type { Point } from '../../plan/plan'
import { BACK_PANEL_MM, curveOf, isBoxCase, isNiche, lookAt, NICHE_FRAME, nicheCells, railHeights, realShelves, SHELF, topAt, type SceneUnitShape } from '../geometry'
import type { SceneUnit } from '../look'

// Task K.2a: one level of a counter as a box, for opening it on its own. Everything in mm in the unit's frame.

export interface Region {
  x0: number
  x1: number
  y0: number
  y1: number
  z0: number
  z1: number
}

/** An open counter without a lid: this much air counts as the level's opening (as on the PDF sheets). */
const OPEN_AIR_MM = 400
/** The frame kept round an open row of a Dikko board and an open box of a niche case. */
export const LEDGE = 22

/** The opening of a level (0 = deck, 1… = shelf from the bottom): from its surface to the next shelf's underside or the top; null when there is no such level. */
export function levelRegion(unit: SceneUnitShape, glass: GlassStyle, shelf: number): Region | null {
  const l = unitLevels(unit, glass).find((x) => x.board === 0 && x.shelf === shelf)
  if (!l) return null
  const back = (lookAt(unit, shelf)?.backPanel ?? 'None') === 'None' ? l.z0 : l.z0 - BACK_PANEL_MM // behind its standing panel
  return { x0: l.x0, x1: l.x1, y0: l.y, y1: l.y + (Number.isFinite(l.clear) ? l.clear + (l.slope?.rise ?? 0) : OPEN_AIR_MM), z0: back, z1: l.z1 }
}

/** The gold line round a chosen level, front-on (mm, from the floor): the outline of a shaped niche's opening, else the level's box. */
export function levelOutline(unit: SceneUnitShape, glass: GlassStyle, shelf: number): Point[] {
  const r = levelRegion(unit, glass, shelf)
  if (!r) return []
  const lift = unit.fromFloorMm ?? 0
  return curveOf(unit, glass)?.map((p) => ({ x: p.x, y: p.y + lift })) ?? [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }]
}

/** A Dikko board's row (1…), whose things hang on the rails; null for its flat part and every other unit. */
export const hangingRow = (unit: SceneUnitShape, glass: GlassStyle, shelf: number) => (shelf > 0 && railHeights(unit, glass).length ? levelRegion(unit, glass, shelf) : null)

/** The openings of a level side by side: its niches, else the whole level. */
export function levelOpenings(unit: SceneUnitShape, glass: GlassStyle, shelf: number): Region[] {
  const r = levelRegion(unit, glass, shelf)
  if (!r) return []
  const cells = nicheCells(unit, glass).filter((c) => c.shelf === shelf)
  return cells.length ? cells.map((c) => ({ ...r, x0: c.x0, x1: c.x1 })) : [r]
}

/** The deck and every shelf; on a niche panel its rows, in a niche case its boxes. */
export function levelCount(unit: SceneUnitShape, glass: GlassStyle): number {
  const cells = nicheCells(unit, glass)
  return cells.length ? new Set(cells.map((c) => c.shelf)).size : 1 + realShelves(unit).length
}

/** The whole unit, from the floor it hangs above (y 0). */
export const unitBox = (u: SceneUnitShape): Region => ({ x0: -u.widthMm / 2, x1: u.widthMm / 2, y0: 0, y1: (u.fromFloorMm ?? 0) + u.heightMm, z0: -u.depthMm / 2, z1: u.depthMm / 2 })

/** An open level with what it stands on and the cabinet's full width and depth: what stays on the stage. */
export function levelStage(unit: SceneUnitShape, glass: GlassStyle, shelf: number): Region | null {
  const r = levelRegion(unit, glass, shelf)
  if (!r) return null
  const lift = unit.fromFloorMm ?? 0
  if (isNiche(unit, glass)) return { ...unitBox(unit), y0: lift, y1: lift + unit.heightMm } // one space: it opens whole
  const row = hangingRow(unit, glass, shelf)
  if (row) return { ...unitBox(unit), y0: row.y0 - LEDGE, y1: row.y1 + LEDGE }
  if (isBoxCase(unit, glass)) return { ...unitBox(unit), x0: r.x0 - LEDGE, x1: r.x1 + LEDGE, y0: r.y0 - LEDGE, y1: r.y1 + LEDGE }
  const slab = shelf > 0 && !nicheCells(unit, glass).length ? SHELF : 40
  return { x0: -unit.widthMm / 2, x1: unit.widthMm / 2, y0: Math.max(0, r.y0 - slab), y1: r.y1, z0: -unit.depthMm / 2, z1: unit.depthMm / 2 }
}

/** The stage made big enough for what sticks out of it: a prop that is too tall is seen going through the board above. */
export function widened(stage: Region, boxes: Pick<Region, 'x0' | 'x1' | 'y0' | 'y1'>[]): Region {
  const clear = 40 // its outline
  return boxes.reduce<Region>((s, b) => ({ ...s, x0: Math.min(s.x0, b.x0 - clear), x1: Math.max(s.x1, b.x1 + clear), y1: b.y1 > s.y1 ? b.y1 + clear : s.y1 }), stage)
}

/** The level a prop, a group of trays or a base belongs to, through the base it stands on; null = none (it is gone). */
export function shelfOfThing(unit: SceneUnit, hit: GroupHit): number | null {
  const bases = unit.bases ?? []
  if (hit.base !== undefined) return bases[hit.base] ? shelfOf(bases, hit.base) : null
  const thing = hit.tray !== undefined ? unit.trays?.[hit.tray] : unit.placements[hit.placement ?? -1]
  if (!thing) return null
  return thing.onBase ? shelfOf(bases, thing.onBase - 1) : thing.shelf
}

/** The base (0…) a prop or a group of trays stands on; null = on the shelf itself, or it is a base. */
export function baseUnder(unit: SceneUnit, hit: GroupHit): number | null {
  if (hit.base !== undefined) return null
  const thing = hit.tray !== undefined ? unit.trays?.[hit.tray] : unit.placements[hit.placement ?? -1]
  return thing?.onBase ? thing.onBase - 1 : null
}

/** The level a point seen at this height belongs to: a shelf's front edge is the level on it; null on the base or the canopy. */
export function levelAtHeight(unit: SceneUnitShape, glass: GlassStyle, y: number, x = 0): number | null {
  if (isBoxCase(unit, glass)) {
    // Task K.5: the box there; on the frame the nearest one.
    const lift = unit.fromFloorMm ?? 0
    const away = (c: { x0: number; x1: number; y0: number; y1: number }) => Math.hypot(Math.max(0, c.x0 - x, x - c.x1), Math.max(0, c.y0 + lift - y, y - c.y1 - lift))
    const near = nicheCells(unit, glass).map((c) => ({ shelf: c.shelf, mm: away(c) })).sort((a, b) => a.mm - b.mm)[0]!
    return near.mm <= NICHE_FRAME ? near.shelf : null
  }
  for (let k = levelCount(unit, glass) - 1; k >= 0; k--) {
    const r = levelRegion(unit, glass, k)
    if (r && y >= r.y0 - SHELF - 1 && y <= r.y1 + 1) return k
  }
  return null
}

export interface PanelShape {
  /** Its middle, across the level. */
  x: number
  widthMm: number
  heightMm: number
  arch: boolean
  /** In a curved opening: how high and how low the panel reaches at x (mm above the level). */
  top?: (x: number) => number
  bottom?: (x: number) => number
}

/** The standing panels in an opening, 90% as high as it; the sheets (ShopDesignPdf.StandingPanel) use the same widths. */
export function panelShapes({ x0, x1, y0, y1 }: Omit<Region, 'z0' | 'z1'>, panel: BackPanel, curve?: { unit: SceneUnitShape; glass: GlassStyle }): PanelShape[] {
  const pts = curve && curveOf(curve.unit, curve.glass)
  if (pts) {
    const top = (x: number) => topAt(pts, x) + (curve.unit.fromFloorMm ?? 0) - y0 - 8
    return panelShapes({ x0, x1, y0, y1 }, panel).map((s) => {
      if (!s.arch) {
        const half = Math.max(...pts.map((p) => p.x))
        return { ...s, widthMm: 2 * half, heightMm: y1 - y0 - 8, top, bottom: (x) => Math.max(0, (curve.unit.fromFloorMm ?? 0) - topAt(pts, x, -1) - y0) }
      }
      // Lower until its round top is inside the curve.
      const r = Math.min(s.widthMm / 2, s.heightMm)
      const most = Array.from({ length: 21 }, (_, i) => (i / 10 - 1) * r).map((dx) => top(s.x + dx) + r - Math.sqrt(r * r - dx * dx))
      return { ...s, heightMm: Math.max(r, Math.min(s.heightMm, ...most)) }
    })
  }
  const [w, h] = [x1 - x0, (y1 - y0) * 0.9]
  if (panel === 'None' || w < 40 || h < 40) return []
  if (panel === 'Fluted') return [{ x: (x0 + x1) / 2, widthMm: w, heightMm: h, arch: false }]
  if (panel === 'Arch') return [{ x: (x0 + x1) / 2, widthMm: Math.min(w * 0.6, h * 1.2), heightMm: h, arch: true }]
  // The outer two a little lower, as on the website.
  return [0, 1, 2].map((i) => ({ x: x0 + (w * (i + 0.5)) / 3, widthMm: Math.min(w * 0.28, h * 0.8), heightMm: i === 1 ? h : h * 0.85, arch: true }))
}

/** The ring under a thing: its middle and how far out it goes (mm). */
export function ringOf(b: OuterBox): { x: number; z: number; r: number } {
  const [w, d] = b.turned ? [b.turned.widthMm, b.turned.depthMm] : [b.x1 - b.x0, b.z1 - b.z0]
  return { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, r: Math.hypot(w, d) / 2 + 12 }
}
