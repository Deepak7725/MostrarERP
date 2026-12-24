// Unit maths for shop designs (task D.3). Everything in whole mm, on the plan axes of plan.ts (x to the right, y down = into the room).
//
// Decided 26 Nov 2026 with the owner: Fill wall fills each free stretch between openings on its own, with pillars only
// between units, and shows the left-over (the salesperson widens a unit by hand). Overlaps, units past the wall end and
// units over an opening are warnings only. Codes: the first letter of the unit type's name + the next number for that letter.

import type { FloorPlanUnit } from './FloorPlan'
import { along, inRoom, mm, outward, tracePlan, type Point } from './plan'
import type { GlassStyle } from '../../design-library/designLibraryApi'
import type { TopShape } from '../siteDesignsApi'
import { hasOutline, lArms, lOutline, outlineOf, type CornerSide } from '../scene/geometry'

export interface Span {
  start: number
  end: number
}

/** A part of a wall where no unit can stand. */
export type Block = { fromLeftMm: number; widthMm: number }

export interface WallUnit {
  fromLeftMm: number
  widthMm: number
  pillarAfterMm: number
  /** Task D.11: for the height check of overlaps; missing = the unit stands on the floor and is as tall as the wall. */
  heightMm?: number
  fromFloorMm?: number | null
}

type Rise = { heightMm?: number | null; fromFloorMm?: number | null }

/** Bottom and top in mm from the floor (task D.11: a hanging unit starts at its From floor; no height = up to the ceiling). */
const rise = (u: Rise) => {
  const bottom = u.fromFloorMm ?? 0
  return [bottom, bottom + (u.heightMm ?? Infinity)] as const
}

/** True when two units share some height (task D.11: boxes in rows one above the other do not overlap). */
export function heightsOverlap(a: Rise, b: Rise): boolean {
  const [[a0, a1], [b0, b1]] = [rise(a), rise(b)]
  return a0 < b1 && b0 < a1
}

export interface FilledUnit extends WallUnit {
  stretch: Span
}

/** The parts of a wall not covered by an opening, left to right. */
export function freeStretches(lengthMm: number, openings: Block[]): Span[] {
  const blocked = openings
    .map((o) => ({ start: Math.max(0, o.fromLeftMm), end: Math.min(lengthMm, o.fromLeftMm + o.widthMm) }))
    .filter((b) => b.end > b.start)
    .sort((a, b) => a.start - b.start)
  const free: Span[] = []
  let at = 0
  for (const b of blocked) {
    if (b.start > at) free.push({ start: at, end: b.start })
    at = Math.max(at, b.end)
  }
  if (lengthMm > at) free.push({ start: at, end: lengthMm })
  return free
}

/** Fill wall: as many units of `widthMm` as fit in each free stretch, with `pillarMm` between them (none after the last). */
export function fillWall(lengthMm: number, openings: Block[], widthMm: number, pillarMm: number): FilledUnit[] {
  if (!(widthMm > 0) || !(pillarMm >= 0)) return []
  return freeStretches(lengthMm, openings).flatMap((stretch) => {
    const count = Math.floor((stretch.end - stretch.start + pillarMm) / (widthMm + pillarMm))
    return Array.from({ length: Math.max(0, count) }, (_, k) => ({
      stretch,
      fromLeftMm: stretch.start + k * (widthMm + pillarMm),
      widthMm,
      pillarAfterMm: k < count - 1 ? pillarMm : 0,
    }))
  })
}

/**
 * Task E.4 wall preset "Showcases with corner towers": a tower of `towerMm` in each corner (the first place clear of
 * `towerBlocks`, only where no opening is in the way and no unit would fit between it and the corner), then Fill wall between them, clear of `blocks`, with a pillar beside
 * each tower. The towers come back with `tower: true`; every unit has its pillar so the left-over is the real free mm.
 */
export function fillWithTowers(
  lengthMm: number, openings: Block[], widthMm: number, pillarMm: number, towerMm: number, towerBlocks: Block[], blocks: Block[],
): (FilledUnit & { tower: boolean })[] {
  if (!(towerMm > 0) || !(pillarMm >= 0)) return []
  const stretches = freeStretches(lengthMm, openings)
  const stretchOf = (from: number, to: number) => stretches.find((s) => from >= s.start && to <= s.end)
  const room = freeStretches(lengthMm, towerBlocks).filter((s) => s.end - s.start >= towerMm)
  const left = room[0]?.start ?? 0
  const right = (room.at(-1)?.end ?? 0) - towerMm
  const wasted = (rest: Block) => fillWall(lengthMm, [...openings, ...blocks, rest], widthMm, pillarMm).length > 0
  const stands = (from: number, rest: Block) => room.length > 0 && !!stretchOf(from, from + towerMm) && !wasted(rest)
  const atLeft = stands(left, { fromLeftMm: left, widthMm: lengthMm })
  const atRight = stands(right, { fromLeftMm: 0, widthMm: right + towerMm }) && (!atLeft || right >= left + towerMm)
  const towers = [...(atLeft ? [left] : []), ...(atRight ? [right] : [])]
    .map((from) => ({ stretch: stretchOf(from, from + towerMm)!, fromLeftMm: from, widthMm: towerMm, pillarAfterMm: 0, tower: true }))
  const corners = towers.map((t, k) => (atLeft && k === 0 ? { fromLeftMm: 0, widthMm: left + towerMm + pillarMm } : { fromLeftMm: t.fromLeftMm - pillarMm, widthMm: lengthMm - t.fromLeftMm + pillarMm }))
  const between = fillWall(lengthMm, [...openings, ...blocks, ...corners], widthMm, pillarMm).map((u) => ({ ...u, stretch: stretchOf(u.fromLeftMm, u.fromLeftMm + u.widthMm)!, tower: false }))
  const all = [...towers, ...between].sort((a, b) => a.fromLeftMm - b.fromLeftMm)
  // A pillar after every unit that has a neighbour in the same free stretch (fillWall leaves it off the last of its run), but not into a block.
  return all.map((u, k) => {
    const next = all[k + 1]
    const end = u.fromLeftMm + u.widthMm
    return next?.stretch === u.stretch && !blocks.some((b) => b.fromLeftMm < next.fromLeftMm && b.fromLeftMm + b.widthMm > end) ? { ...u, pillarAfterMm: pillarMm } : u
  })
}

/**
 * The mm still free in each stretch that has units: its length less the units and the pillars between them
 * (a negative number = the units run over). Stretches without units are left out.
 */
export function leftovers(lengthMm: number, openings: Block[], units: WallUnit[]): (Span & { mm: number })[] {
  return freeStretches(lengthMm, openings).flatMap((s) => {
    const inside = units.filter((u) => u.fromLeftMm >= s.start && u.fromLeftMm < s.end).sort((a, b) => a.fromLeftMm - b.fromLeftMm)
    if (inside.length === 0) return []
    const used = inside.reduce((sum, u, i) => sum + u.widthMm + (i < inside.length - 1 ? u.pillarAfterMm : 0), 0)
    return [{ ...s, mm: s.end - s.start - used }]
  })
}

type WallOpening = { fromLeftMm: number; widthMm: number; name?: string | null; type?: string } & Rise

/** Problems with one wall unit: past the wall end, over an opening, overlapping another unit on the same wall (both by height too). */
export function wallUnitWarnings(lengthMm: number, openings: WallOpening[], units: WallUnit[]): string[][] {
  return units.map((u, i) => {
    const end = u.fromLeftMm + u.widthMm
    const out: string[] = []
    if (end > lengthMm) out.push(`Runs ${mm(end - lengthMm)} past the end of the wall.`)
    const hit = openings.find((o) => u.fromLeftMm < o.fromLeftMm + o.widthMm && o.fromLeftMm < end && heightsOverlap(u, o))
    if (hit) out.push(`Covers ${hit.name || hit.type || 'an opening'}.`)
    if (units.some((v, j) => j !== i && u.fromLeftMm < v.fromLeftMm + v.widthMm && v.fromLeftMm < end && heightsOverlap(u, v))) out.push('Overlaps another unit.')
    return out
  })
}

/**
 * After a unit's width or pillar changes by `deltaMm`, the units after it in the same stretch move along with it
 * (so a row stays a row). Units in later stretches stay put.
 */
export function shiftAfter<T extends WallUnit>(units: T[], index: number, oldEndMm: number, deltaMm: number, stretchEndMm: number): T[] {
  if (deltaMm === 0) return units
  return units.map((u, i) => (i !== index && u.fromLeftMm >= oldEndMm && u.fromLeftMm < stretchEndMm ? { ...u, fromLeftMm: Math.max(0, u.fromLeftMm + deltaMm) } : u))
}

/** A wall unit's place when its edit box opened, and From left of every unit on its wall then, in mm. */
export type UnitBefore = { from: number; end: number; pillar: number; row: number[] }

/**
 * After the edit box closes: when unit `index` got wider or narrower (or its pillar changed), the units after it in its row
 * move along. A unit that was moved (From left changed) pushes nothing, and only units at its height are its row.
 */
export function rowAfterEdit<T extends WallUnit>(units: T[], index: number, before: Omit<UnitBefore, 'row'>, stretchEndMm: number): T[] {
  const u = units[index]!
  if (u.fromLeftMm !== before.from) return units
  const delta = u.widthMm + u.pillarAfterMm - (before.end - before.from + before.pillar)
  return shiftAfter(units, index, before.end + before.pillar, delta, stretchEndMm).map((m, k) => (heightsOverlap(u, m) ? m : units[k]!))
}

/** True when a unit of `u`'s width and height put at `fromMm` would cover any of `items` (openings or units). */
const covers = (u: WallUnit, fromMm: number, items: (Block & Rise)[]) =>
  items.some((o) => fromMm < o.fromLeftMm + o.widthMm && o.fromLeftMm < fromMm + u.widthMm && heightsOverlap(u, o))

/**
 * Task F.49: the parts of wall `i` where a unit of this depth and height would hit something that is not on that wall: a
 * free-standing unit or a unit of another wall (as at a corner, task D.19). Each shape is cut to the strip the unit would
 * stand in; one that only touches the strip (up to 1 mm, as shapesOverlap) blocks nothing.
 */
export function wallBlocks(walls: ShapeWall[], i: number, free: ShapeFree[], unit: { depthMm: number } & Rise): Block[] {
  const { points } = tracePlan(walls)
  return stripBlocks(points, i, unit.depthMm, [
    ...walls.flatMap((w, j) => (j === i ? [] : w.units.filter((u) => heightsOverlap(u, unit)).map((u) => wallUnitCorners(points[j]!, points[j + 1]!, u)))),
    ...free.filter((u) => heightsOverlap(u, unit)).flatMap(freeUnitParts),
  ])
}

function stripBlocks(points: Point[], i: number, depthMm: number, shapes: Point[][]): Block[] {
  const [a, b] = [points[i]!, points[i + 1]!]
  const out = outward(a, b)
  return shapes.flatMap((shape) => {
    // Along the wall (t) and into the room (d).
    const at = shape.map((p) => ({ t: -(p.x - a.x) * out.y + (p.y - a.y) * out.x, d: -(p.x - a.x) * out.x - (p.y - a.y) * out.y }))
    if (Math.max(...at.map((p) => p.d)) <= 1 || Math.min(...at.map((p) => p.d)) >= depthMm - 1) return []
    const inside = at.flatMap((p, k) => {
      const q = at[(k + 1) % at.length]!
      const crossings = [0, depthMm].filter((d) => (p.d < d) !== (q.d < d)).map((d) => p.t + ((q.t - p.t) * (d - p.d)) / (q.d - p.d))
      return p.d >= 0 && p.d <= depthMm ? [p.t, ...crossings] : crossings
    })
    if (inside.length === 0) return []
    const [from, to] = [Math.floor(Math.min(...inside) + 0.01), Math.ceil(Math.max(...inside) - 0.01)] // 0.01: rounding noise
    return to > from && to > 0 && from < Math.hypot(b.x - a.x, b.y - a.y) ? [{ fromLeftMm: from, widthMm: to - from }] : []
  })
}

/** The free stretches of wall `i` for a unit of this depth and height: clear of openings, units and pillars, counters, and the walls and units at a corner. */
export function freeForUnit(walls: ShapeWall[], i: number, free: ShapeFree[], unit: { depthMm: number } & Rise): Span[] {
  const wall = walls[i]!
  const { points } = tracePlan(walls)
  return freeStretches(wall.lengthMm, [
    ...wall.openings.filter((o) => heightsOverlap(o, unit)),
    ...wall.units.filter((u) => heightsOverlap(u, unit)).map((u) => ({ fromLeftMm: u.fromLeftMm, widthMm: u.widthMm + u.pillarAfterMm })),
    ...wallBlocks(walls, i, free, unit),
    ...stripBlocks(points, i, unit.depthMm, walls.flatMap((_, j) => (j === i ? [] : [[points[j]!, points[j + 1]!]]))),
  ])
}

/**
 * Task F.49: From left for a new unit on wall `i`: right after `beside` (past its pillar) when that is free, else the free
 * spot nearest to it (no `beside`: nearest the start of the wall). Clear of openings, units and their pillars, counters,
 * and the walls and units at a corner. Null = no room. Other units never move.
 */
export function freeOnWall(walls: ShapeWall[], i: number, free: ShapeFree[], unit: Omit<WallUnit, 'fromLeftMm'> & { depthMm: number }, beside?: WallUnit): number | null {
  const stretches = freeForUnit(walls, i, free, unit).filter((s) => s.end - s.start >= unit.widthMm)
  const after = beside ? beside.fromLeftMm + beside.widthMm + beside.pillarAfterMm : 0
  if (stretches.some((s) => after >= s.start && after + unit.widthMm <= s.end)) return after
  const wanted = beside?.fromLeftMm ?? 0
  // On the left of something: with room for its own pillar, when there is.
  const spots = stretches.map((s) => Math.max(s.start, Math.min(wanted, s.end - unit.widthMm - unit.pillarAfterMm)))
  return spots.sort((p, q) => Math.abs(p - wanted) - Math.abs(q - wanted))[0] ?? null
}

/**
 * Task F.4 (owner, 18 Dec 2026): where a copy of a free-standing unit can go, touching it along its own angle: on its right,
 * left, back and front, in that order (whole mm). The caller keeps the first one where nothing sticks out.
 */
export function besideSpots(u: { xMm: number; yMm: number; widthMm: number; depthMm: number; rotationDegrees: number }): { xMm: number; yMm: number }[] {
  const r = (u.rotationDegrees * Math.PI) / 180
  const [cos, sin] = [Math.cos(r), Math.sin(r)]
  return [[u.widthMm, 0], [-u.widthMm, 0], [0, u.depthMm], [0, -u.depthMm]].map(([x, y]) => ({
    xMm: Math.round(u.xMm + x! * cos - y! * sin),
    yMm: Math.round(u.yMm + x! * sin + y! * cos),
  }))
}

type Place = { xMm: number; yMm: number; rotationDegrees: number }

/**
 * Task F.44: whether a point is inside the shop. While the walls do not close yet, the room side of every wall counts too
 * (one wall alone has no inside).
 */
export function inShop({ points, closes }: ReturnType<typeof tracePlan>, p: Point): boolean {
  if (inRoom([...points, points[0]!], p)) return true
  return !closes && points.slice(1).every((b, i) => {
    const [a, out] = [points[i]!, outward(points[i]!, b)]
    return (p.x - a.x) * out.x + (p.y - a.y) * out.y < 0
  })
}

/**
 * Task F.44: where a new free-standing unit fits, inside the shop and clear of walls and other units: the first free one of
 * `first`, else the free spot nearest to where `unit` is, as turned, else turned 90°. Null = no room. Only shapes are
 * compared: checking the whole design (stickOuts) at each spot is too slow, and it does not see a unit outside the shop.
 */
export function freeSpot(walls: ShapeWall[], free: ShapeFree[], unit: ShapeFree, first: Place[] = [], STEP = 100): Place | null {
  // shortcut: may miss a gap with less than STEP (mm) to spare; use a finer step if that is reported
  const plan = tracePlan(walls)
  const { points, bounds, closes } = plan
  const taken = [
    ...walls.map((_, i) => [points[i]!, points[i + 1]!]),
    ...walls.flatMap((w, i) => w.units.filter((u) => heightsOverlap(u, unit)).map((u) => wallUnitCorners(points[i]!, points[i + 1]!, u))),
    ...free.filter((u) => heightsOverlap(u, unit)).flatMap(freeUnitParts),
  ]
  const middle = (s: Point[]) => ({ x: s.reduce((t, p) => t + p.x, 0) / s.length, y: s.reduce((t, p) => t + p.y, 0) / s.length })
  const fits = (at: Place) => freeUnitParts({ ...unit, ...at }).every((part) => inShop(plan, middle(part)) && !taken.some((t) => shapesOverlap(part, t)))
  const pad = closes ? 0 : unit.widthMm + unit.depthMm
  const steps = (at: number, min: number, max: number) => {
    const from = at + Math.ceil((min - pad - at) / STEP) * STEP
    return Array.from({ length: Math.max(0, Math.floor((max + pad - from) / STEP) + 1) }, (_, k) => from + k * STEP)
  }
  const far = (p: { xMm: number; yMm: number }) => Math.hypot(p.xMm - unit.xMm, p.yMm - unit.yMm)
  const ys = steps(unit.yMm, bounds.minY, bounds.maxY)
  const grid = steps(unit.xMm, bounds.minX, bounds.maxX).flatMap((xMm) => ys.map((yMm) => ({ xMm, yMm }))).sort((p, q) => far(p) - far(q))
  const turned = (rotationDegrees: number) => grid.map((p) => ({ ...p, rotationDegrees }))
  return first.find(fits) ?? turned(unit.rotationDegrees).find(fits) ?? turned(turn(unit.rotationDegrees, 90)).find(fits) ?? null
}

/**
 * Task D.22: Copy units from another wall keeps each unit's From left; units past this wall's end, over one of its openings
 * or where something else stands (`blocks(u)`: a corner or a counter, wallBlocks) are left out.
 */
export function copyOnto<T extends WallUnit>(lengthMm: number, openings: WallOpening[], units: T[], blocks: (u: T) => Block[]): { fit: T[]; out: T[] } {
  const fit: T[] = []
  const out: T[] = []
  for (const u of units) {
    const ok = u.fromLeftMm >= 0 && u.fromLeftMm + u.widthMm <= lengthMm && !covers(u, u.fromLeftMm, [...openings, ...blocks(u)])
    ;(ok ? fit : out).push(u)
  }
  return { fit, out }
}

/** The code letter of a unit type: the first letter of its name (Wall showcase → W, Counter → C). */
export const codeLetter = (typeName: string) => (typeName.trim().match(/[A-Za-z]/)?.[0] ?? 'U').toUpperCase()

/** The next free code for a letter: one more than the highest used (C12 used → C13). */
export function nextCode(letter: string, used: (string | null | undefined)[]): string {
  const pattern = new RegExp(`^${letter}(\\d+)$`, 'i')
  const highest = used.reduce((max, code) => Math.max(max, Number(pattern.exec(code?.trim() ?? '')?.[1] ?? 0)), 0)
  return `${letter}${highest + 1}`
}

/** The four corners of a wall unit on the plan: along the wall from its left end, `depthMm` into the room. */
export function wallUnitCorners(a: Point, b: Point, u: { fromLeftMm: number; widthMm: number; depthMm: number }): Point[] {
  const out = outward(a, b)
  const s = along(a, b, u.fromLeftMm)
  const e = along(a, b, u.fromLeftMm + u.widthMm)
  const d = { x: -out.x * u.depthMm, y: -out.y * u.depthMm }
  return [s, e, { x: e.x + d.x, y: e.y + d.y }, { x: s.x + d.x, y: s.y + d.y }]
}

type FreeShape = {
  xMm: number; yMm: number; widthMm: number; depthMm: number; rotationDegrees: number; topShape?: TopShape; glass?: GlassStyle
  arm1DepthMm?: number; arm2DepthMm?: number; cornerSide?: CornerSide
}

/** Points of a free-standing unit's own frame placed on the plan: centred on x, y, turned clockwise. */
function onPlan(u: FreeShape, points: Point[]): Point[] {
  const r = (u.rotationDegrees * Math.PI) / 180
  const [cos, sin] = [Math.cos(r), Math.sin(r)]
  return points.map(({ x, y }) => ({ x: u.xMm + x * cos - y * sin, y: u.yMm + x * sin + y * cos }))
}

/** Units with their type's glass, which the shape checks need to know a round or L counter. */
export const withGlass = <T extends { unitTypeId: number }>(units: T[], types: { id: number; glass?: GlassStyle }[]) =>
  units.map((u) => ({ ...u, glass: types.find((t) => t.id === Number(u.unitTypeId))?.glass }))

const isL = (u: FreeShape) => !!u.glass && hasOutline(u, u.glass) && u.topShape === 'LShape'

/**
 * The four corners of a free-standing unit: centred on x, y, turned clockwise on the plan. Task D.16: a counter's round,
 * oval or hexagon outline instead (its unit type's glass tells a counter from a wall showcase); task D.17: or its L.
 */
export function freeUnitCorners(u: FreeShape): Point[] {
  if (isL(u)) return onPlan(u, lOutline(u, 0))
  return onPlan(u, outlineOf(u.glass && hasOutline(u, u.glass) ? u.topShape : 'Flat', u.widthMm, u.depthMm))
}

/** Task D.17: the convex pieces the overlap check compares: an L's two arms, else the unit's own outline. */
export function freeUnitParts(u: FreeShape): Point[][] {
  if (!isL(u)) return [freeUnitCorners(u)]
  const box = (a: { x0: number; x1: number; z0: number; z1: number }) => onPlan(u, [{ x: a.x0, y: a.z0 }, { x: a.x1, y: a.z0 }, { x: a.x1, y: a.z1 }, { x: a.x0, y: a.z1 }])
  const { arm1, arm2 } = lArms(u, 0)
  return [box(arm1), box(arm2)]
}

/** True when two convex shapes overlap by more than 1 mm (touching side by side does not count). */
export function shapesOverlap(p: Point[], q: Point[]): boolean {
  for (const shape of [p, q]) {
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i]!
      const b = shape[(i + 1) % shape.length]!
      const axis = { x: a.y - b.y, y: b.x - a.x }
      const length = Math.hypot(axis.x, axis.y) || 1
      const project = (s: Point[]) => s.map((pt) => (pt.x * axis.x + pt.y * axis.y) / length)
      const [pp, qq] = [project(p), project(q)]
      if (Math.max(...pp) <= Math.min(...qq) + 1 || Math.max(...qq) <= Math.min(...pp) + 1) return false
    }
  }
  return true
}

interface ShapeWall {
  lengthMm: number
  cornerDegrees: number
  openings: WallOpening[]
  units: (WallUnit & { depthMm: number })[]
}

type ShapeFree = FreeShape & { heightMm?: number }

/**
 * Plan corners and warnings for every unit: wall units (per wall, in order) and free-standing ones. Units on the same
 * wall are checked along the wall; any other pair (a counter, or units on two walls meeting in a corner) by their shapes.
 */
export function unitLayout(walls: ShapeWall[], free: ShapeFree[]) {
  const plan = tracePlan(walls)
  const wall = walls.map((w, i) => w.units.map((u) => wallUnitCorners(plan.points[i]!, plan.points[i + 1]!, u)))
  const freeShapes = free.map(freeUnitCorners)
  const wallWarnings = walls.map((w) => wallUnitWarnings(w.lengthMm, w.openings, w.units))
  const freeWarnings = free.map(() => [] as string[])
  const all = [
    ...wall.flatMap((shapes, i) => shapes.map((shape, j) => ({ parts: [shape], wall: i, warn: wallWarnings[i]![j]!, unit: walls[i]!.units[j]! as ShapeFree | WallUnit }))),
    ...free.map((u, j) => ({ parts: freeUnitParts(u), wall: -1, warn: freeWarnings[j]!, unit: u as ShapeFree | WallUnit })),
  ]
  for (let a = 0; a < all.length; a++) {
    for (let b = a + 1; b < all.length; b++) {
      const [p, q] = [all[a]!, all[b]!]
      if (p.wall >= 0 && p.wall === q.wall) continue
      if (p.parts.some((a) => q.parts.some((b) => shapesOverlap(a, b))) && heightsOverlap(p.unit, q.unit)) {
        for (const x of [p, q]) if (!x.warn.includes('Overlaps another unit.')) x.warn.push('Overlaps another unit.')
      }
    }
  }
  return { wall, free: freeShapes, wallWarnings, freeWarnings }
}

type PlanUnit = ShapeFree & WallUnit & { unitTypeId: number; code: string | null; name: string }

/** unitLayout plus the shapes FloorPlan draws: coloured by unit type, labelled with the code, red when something is wrong. */
export function planUnits(walls: (Omit<ShapeWall, 'units'> & { units: PlanUnit[] })[], free: PlanUnit[], unitTypes: { id: number; planColour: string; glass?: GlassStyle }[]) {
  const placed = withGlass(free, unitTypes)
  const layout = unitLayout(walls, placed)
  const colour = (typeId: number) => unitTypes.find((t) => t.id === Number(typeId))?.planColour ?? '#9A9A9A'
  const shape = (u: PlanUnit, corners: Point[], warn: string[], key: string, freeIndex?: number): FloorPlanUnit => ({
    key, corners, freeIndex, colour: colour(u.unitTypeId), label: u.code || '', warn: warn.length > 0,
    title: `${u.code ? `${u.code} · ` : ''}${u.name}: ${u.widthMm} × ${u.depthMm} mm${warn.length ? `. ${warn.join(' ')}` : ''}`,
  })
  // Task E.5: what a free-standing unit is compared with: every other unit (by shape and height) and the walls (for the gap).
  const plan = tracePlan(walls)
  const others = (j: number) => [
    ...walls.flatMap((w, i) => w.units.map((u, k) => ({ unit: u as Rise, parts: [layout.wall[i]![k]!] }))),
    ...placed.flatMap((u, k) => (k === j ? [] : [{ unit: u as Rise, parts: freeUnitParts(u) }])),
  ]
  /** Task F.32: a drag may not jump over a wall: out of a closed room, or across a wall of an open one. Sizes can still be typed. */
  const jumpsWall = (from: Point, to: Point) => (plan.closes ? inRoom(plan.points, from) && !inRoom(plan.points, to) : walls.some((_, i) => shapesOverlap([from, to], [plan.points[i]!, plan.points[i + 1]!])))
  /** The units (by their place in the list) that free unit `j` runs into at `change`. */
  const touches = (j: number, change: Partial<FreeShape> = {}) => {
    const u = { ...placed[j]!, ...change }
    const parts = freeUnitParts(u)
    return others(j).flatMap((o, k) => (heightsOverlap(u, o.unit) && o.parts.some((p) => parts.some((q) => shapesOverlap(p, q))) ? [k] : []))
  }
  /** Task E.5: true when free unit `j` may go to `change` (no overlap, not through a wall; one that already overlaps may move anywhere). */
  const canPlace = (j: number, change: Partial<FreeShape>) => {
    const u = { ...placed[j]!, ...change }
    if (jumpsWall({ x: placed[j]!.xMm, y: placed[j]!.yMm }, { x: u.xMm, y: u.yMm })) return false
    if (layout.freeWarnings[j]!.includes('Overlaps another unit.')) return true
    const parts = freeUnitParts(u)
    // Task F.30: nor through a wall, so a drag past it stops against the wall instead of jumping back on release.
    const through = (list: Point[][]) => walls.some((_, i) => list.some((p) => shapesOverlap(p, [plan.points[i]!, plan.points[i + 1]!])))
    if (through(parts) && !through(freeUnitParts(placed[j]!))) return false
    return touches(j, change).length === 0
  }
  /** mm from free unit `j` (put at `change`) to the nearest unit and to the nearest wall; Infinity = there is none. */
  const gaps = (j: number, change: Partial<FreeShape> = {}) => {
    const parts = freeUnitParts({ ...placed[j]!, ...change })
    const nearest = (shapes: Point[][]) => Math.min(...shapes.flatMap((o) => parts.map((p) => shapeGap(p, o))))
    return { unit: nearest(others(j).flatMap((o) => o.parts)), wall: nearest(walls.map((_, i) => [plan.points[i]!, plan.points[i + 1]!])) }
  }
  const freeReadout = (u: PlanUnit, j: number) => {
    const { unit, wall } = gaps(j)
    const gap = Math.min(unit, wall)
    return `${u.code || u.name} · X ${mm(Number(u.xMm))} · Y ${mm(Number(u.yMm))} · ${Math.round(Number(u.rotationDegrees) || 0)}°${Number.isFinite(gap) ? ` · ${mm(Math.round(gap))} to the nearest unit or wall` : ''}`
  }
  const shapes = [
    ...walls.flatMap((w, i) => w.units.map((u, j) => ({
      ...shape(u, layout.wall[i]![j]!, layout.wallWarnings[i]![j]!, `w${i}-${j}`), wallIndex: i, unitIndex: j, fromLeftMm: u.fromLeftMm,
      readout: () => {
        const [left, right] = wallGaps(w.lengthMm, w.openings, w.units, j)
        return `${u.code || u.name} · From left ${mm(u.fromLeftMm)} · ${mm(left)} free on the left · ${mm(right)} on the right`
      },
    }))),
    ...free.map((u, j) => {
      const corners = layout.free[j]!
      // Task D.17: an L's label goes in its corner square, between its outer and inner corners (lOutline points 5 and 2).
      const ell = u.topShape === 'LShape' && corners.length === 6
      return {
        ...shape(u, corners, layout.freeWarnings[j]!, `f${j}`, j), at: { x: Number(u.xMm), y: Number(u.yMm) }, rotation: Number(u.rotationDegrees) || 0,
        readout: () => freeReadout(u, j),
        ...(ell ? { labelAt: { x: (corners[2]!.x + corners[5]!.x) / 2, y: (corners[2]!.y + corners[5]!.y) / 2 } } : {}),
      }
    }),
  ]
  return { layout, shapes, canPlace, touches, gaps }
}

/**
 * Task E.5 (owner, 17 Dec 2026): where a wall unit dragged to `wantedMm` (From left) lands: 10 mm steps, pulled to a wall end,
 * an opening's edge or the next unit (past the pillar) within `magnetMm`; it never covers an opening or a unit at its height
 * (it stops at the free spot nearest the finger). A unit that already overlaps something may go anywhere, so it can be dragged out.
 */
export function slideWallUnit(lengthMm: number, openings: WallOpening[], units: WallUnit[], index: number, wantedMm: number, magnetMm: number): number {
  const u = units[index]!
  const blockers = [...openings, ...units.filter((_, k) => k !== index)].filter((o) => heightsOverlap(u, o))
  const max = lengthMm - u.widthMm
  const targets = [
    0, max,
    // After a unit: past its pillar; before a unit: leave this unit's own pillar. Openings: edge to edge.
    ...blockers.flatMap((o) => ('pillarAfterMm' in o
      ? [o.fromLeftMm + o.widthMm + Number(o.pillarAfterMm), o.fromLeftMm - u.widthMm - u.pillarAfterMm]
      : [o.fromLeftMm + o.widthMm, o.fromLeftMm - u.widthMm])),
  ]
  const byDistance = (a: number, b: number) => Math.abs(a - wantedMm) - Math.abs(b - wantedMm)
  const magnet = targets.filter((t) => Math.abs(t - wantedMm) <= magnetMm).sort(byDistance)[0]
  const first = Math.max(0, Math.min(magnet ?? snap(wantedMm), max))
  if (covers(u, u.fromLeftMm, blockers)) return first
  const free = (from: number) => from >= 0 && from <= max && !covers(u, from, blockers)
  return [first, ...targets].filter(free).sort(byDistance)[0] ?? u.fromLeftMm
}

/** Task E.5: the free mm on each side of wall unit `index`, to the next unit at its height, opening or wall end. */
export function wallGaps(lengthMm: number, openings: WallOpening[], units: WallUnit[], index: number): [number, number] {
  const u = units[index]!
  const end = u.fromLeftMm + u.widthMm
  const others = [...openings, ...units.filter((_, k) => k !== index)].filter((o) => heightsOverlap(u, o))
  const left = Math.max(0, ...others.map((o) => o.fromLeftMm + o.widthMm).filter((e) => e <= u.fromLeftMm))
  const right = Math.min(lengthMm, ...others.map((o) => o.fromLeftMm).filter((s) => s >= end))
  return [u.fromLeftMm - left, right - end]
}

/** Task E.5: the shortest distance between two shapes that do not overlap (a wall is a shape of two points). */
export function shapeGap(p: Point[], q: Point[]): number {
  const toSegment = (pt: Point, a: Point, b: Point) => {
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(pt.x - a.x - t * dx, pt.y - a.y - t * dy)
  }
  const edges = (s: Point[]) => s.map((a, i) => [a, s[(i + 1) % s.length]!] as const)
  return Math.min(...p.flatMap((pt) => edges(q).map(([a, b]) => toSegment(pt, a, b))), ...q.flatMap((pt) => edges(p).map(([a, b]) => toSegment(pt, a, b))))
}

/** Turn buttons step this many degrees; the result stays between 0 and 359. */
export const TURN_STEP = 15
export const turn = (degrees: number, by: number) => (((Math.round(degrees) + by) % 360) + 360) % 360

/** Dragging on the plan moves in steps of this many mm. */
export const DRAG_STEP_MM = 10
export const snap = (value: number) => Math.round(value / DRAG_STEP_MM) * DRAG_STEP_MM

type TypeKind = { name: string; glass: GlassStyle; glassHeightMm: number; drawerCount: number }

/** Task E.6: a drawer unit is a no-glass counter-type with drawers; a counter is any other glass-box type. */
export const isDrawerUnit = (t: TypeKind | undefined) => !!t && t.glass === 'Box' && t.glassHeightMm === 0 && t.drawerCount > 0
export const isCounter = (t: TypeKind | undefined) => !!t && t.glass === 'Box' && !isDrawerUnit(t)

/** Task E.6: the Add buttons: wall units (front glass, none, towers) on a wall; counters and towers free-standing. */
export const wallTypes = <T extends TypeKind>(types: T[]) => types.filter((t) => t.glass !== 'Box')
export const freeTypes = <T extends TypeKind>(types: T[]) => types.filter((t) => t.glass === 'Box' || t.glass === 'AllRound')

/** Task E.6: where a unit `depthMm` deep stands flush behind a counter (its back to the counter's back, facing the other way). */
export function behind(counter: { xMm: number; yMm: number; depthMm: number; rotationDegrees: number }, depthMm: number) {
  const r = (counter.rotationDegrees * Math.PI) / 180
  const d = (counter.depthMm + depthMm) / 2
  return { xMm: Math.round(counter.xMm + Math.sin(r) * d), yMm: Math.round(counter.yMm - Math.cos(r) * d), rotationDegrees: (counter.rotationDegrees + 180) % 360 }
}
