// Task E.10: a plan PDF or photo under the 2D plan, scaled from one known length, and walls traced on it.
// Plan points are mm on screen axes (x right, y down), as in plan.ts. A picture pixel p sits on the plan at
// (xMm, yMm) + turn(angle) · (p · mmPerPx); until the scale is set (mmPerPx 0) one pixel is drawn as 1 mm.

import type { Point } from './plan'

export interface PlanPicture {
  /** mm on the floor per picture pixel; 0 = not set yet. */
  mmPerPx: number
  xMm: number
  yMm: number
  /** Degrees clockwise on screen. */
  angleDegrees: number
  shown: boolean
}

export const NEW_PICTURE: PlanPicture = { mmPerPx: 0, xMm: 0, yMm: 0, angleDegrees: 0, shown: true }

/** Corners within this many degrees of 90, 180 or 270 become exactly that (plans are drawn square; taps are not). */
export const SQUARE_SNAP_DEGREES = 5

const rad = (deg: number) => (deg * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI
const scaleOf = (pic: PlanPicture) => pic.mmPerPx || 1
/** −180 < a ≤ 180. */
const half = (a: number) => { const x = ((a % 360) + 360) % 360; return x > 180 ? x - 360 : x }

/** A picture pixel → plan mm. */
export function toPlan(pic: PlanPicture, px: Point): Point {
  const r = rad(pic.angleDegrees)
  const s = scaleOf(pic)
  return { x: pic.xMm + (px.x * Math.cos(r) - px.y * Math.sin(r)) * s, y: pic.yMm + (px.x * Math.sin(r) + px.y * Math.cos(r)) * s }
}

/** Plan mm → picture pixel. */
export function toPixel(pic: PlanPicture, p: Point): Point {
  const r = rad(pic.angleDegrees)
  const s = scaleOf(pic)
  const dx = (p.x - pic.xMm) / s
  const dy = (p.y - pic.yMm) / s
  return { x: dx * Math.cos(r) + dy * Math.sin(r), y: -dx * Math.sin(r) + dy * Math.cos(r) }
}

/** The SVG transform that draws the picture (in pixels) on the plan. */
export const pictureTransform = (pic: PlanPicture) => `translate(${pic.xMm} ${pic.yMm}) rotate(${pic.angleDegrees}) scale(${scaleOf(pic)})`

/** The picture's four corners on the plan, for fitting the drawing. */
export const pictureCorners = (pic: PlanPicture, widthPx: number, heightPx: number): Point[] =>
  [{ x: 0, y: 0 }, { x: widthPx, y: 0 }, { x: widthPx, y: heightPx }, { x: 0, y: heightPx }].map((p) => toPlan(pic, p))

/**
 * A new picture on a design that has walls already: drawn as wide as the room and centred on it, so it can be lined
 * up (the real scale comes from Line up or Set scale; until then the screen says the scale is not set).
 */
export function fitToRoom(bounds: { minX: number; minY: number; maxX: number; maxY: number }, widthPx: number, heightPx: number): PlanPicture {
  const s = round6(Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1000) / Math.max(widthPx, heightPx, 1))
  return {
    ...NEW_PICTURE,
    mmPerPx: s,
    xMm: Math.round((bounds.minX + bounds.maxX) / 2 - (widthPx * s) / 2),
    yMm: Math.round((bounds.minY + bounds.maxY) / 2 - (heightPx * s) / 2),
  }
}

/** Turn the picture a quarter turn clockwise about its middle (a plan photographed sideways). */
export function turned(pic: PlanPicture, widthPx: number, heightPx: number): PlanPicture {
  const middle = { x: widthPx / 2, y: heightPx / 2 }
  const at = toPlan(pic, middle)
  const next = { ...pic, angleDegrees: half(pic.angleDegrees + 90) }
  const moved = toPlan(next, middle)
  return { ...next, xMm: Math.round(next.xMm + at.x - moved.x), yMm: Math.round(next.yMm + at.y - moved.y) }
}

/** Set the scale: the two tapped ends (plan mm, as drawn now) are `lengthMm` apart. The first end stays where it is. */
export function withScale(pic: PlanPicture, a: Point, b: Point, lengthMm: number): PlanPicture {
  const pa = toPixel(pic, a)
  const pb = toPixel(pic, b)
  const px = Math.hypot(pb.x - pa.x, pb.y - pa.y)
  if (px < 1 || !(lengthMm > 0)) return pic
  const next = { ...pic, mmPerPx: round6(lengthMm / px) }
  const at = toPlan(next, pa)
  return { ...next, xMm: Math.round(next.xMm + a.x - at.x), yMm: Math.round(next.yMm + a.y - at.y) }
}

/**
 * Line up with the walls already typed: the person taps where wall 1 starts and where it ends on the picture. That spot
 * goes to the plan's first corner, the line turns to run to the right (as wall 1 does) and its length sets the scale.
 */
export function lineUp(pic: PlanPicture, start: Point, end: Point, wall1Mm: number): PlanPicture {
  const pa = toPixel(pic, start)
  const pb = toPixel(pic, end)
  const px = Math.hypot(pb.x - pa.x, pb.y - pa.y)
  if (px < 1 || !(wall1Mm > 0)) return pic
  const next = { ...pic, mmPerPx: round6(wall1Mm / px), angleDegrees: round4(half(-deg(Math.atan2(pb.y - pa.y, pb.x - pa.x)))), xMm: 0, yMm: 0 }
  const at = toPlan(next, pa)
  return { ...next, xMm: Math.round(-at.x), yMm: Math.round(-at.y) }
}

export interface TracedRoom {
  walls: { lengthMm: number; cornerDegrees: number }[]
  /** The picture moved and turned so the first wall starts at the plan's first corner and runs to the right. */
  picture: PlanPicture
}

/**
 * Walls from the corners tapped in order (plan mm). `closed`: the last tap went back to the first corner, so the last
 * wall runs back to it. Taps the other way round the room are reversed (walls go clockwise, the room on their right).
 * Lengths round to 10 mm; corners near square snap to it, others to whole degrees. An open trace ends with a 90° corner.
 */
export function wallsFromCorners(points: Point[], closed: boolean, pic: PlanPicture): TracedRoom | null {
  if (points.length < 2 || (closed && points.length < 3)) return null
  let pts = points
  if (closed && signedArea(points) < 0) pts = [points[0]!, ...points.slice(1).reverse()]
  const ring = closed ? [...pts, pts[0]!] : pts
  const headings = ring.slice(1).map((b, i) => deg(Math.atan2(b.y - ring[i]!.y, b.x - ring[i]!.x)))
  const raw = headings.map((h, i) => {
    const a = ring[i]!
    const b = ring[i + 1]!
    const next = headings[i + 1] ?? (closed ? headings[0]! : undefined)
    return { length: Math.hypot(b.x - a.x, b.y - a.y), corner: squareUp(next === undefined ? 90 : 180 - half(next - h)) }
  })
  const lengths = closed ? closeUp(raw) : raw.map((w) => w.length)
  const walls = raw.map((w, i) => ({ lengthMm: Math.max(10, Math.round(lengths[i]! / 10) * 10), cornerDegrees: w.corner }))
  // Move the picture with the room: first corner → (0, 0), first wall → to the right.
  const h0 = headings[0]!
  const r = rad(-h0)
  const dx = pic.xMm - pts[0]!.x
  const dy = pic.yMm - pts[0]!.y
  const picture = {
    ...pic,
    xMm: Math.round(dx * Math.cos(r) - dy * Math.sin(r)),
    yMm: Math.round(dx * Math.sin(r) + dy * Math.cos(r)),
    angleDegrees: round4(half(pic.angleDegrees - h0)),
  }
  return { walls, picture }
}

/**
 * A photo taken a little at an angle makes opposite walls differ, so with square corners the room would not close.
 * Keep the corners and share the gap out over the walls, longer walls taking more (least squares), so it closes.
 */
function closeUp(walls: { length: number; corner: number }[]): number[] {
  let heading = 0
  const dirs = walls.map((w) => { const d = { x: Math.cos(rad(heading)), y: Math.sin(rad(heading)) }; heading += 180 - w.corner; return d })
  const gap = walls.reduce((g, w, i) => ({ x: g.x + w.length * dirs[i]!.x, y: g.y + w.length * dirs[i]!.y }), { x: 0, y: 0 })
  let [a, b, c] = [0, 0, 0] // Σ L·d·dᵀ = [[a, b], [b, c]]
  walls.forEach((w, i) => { const d = dirs[i]!; a += w.length * d.x * d.x; b += w.length * d.x * d.y; c += w.length * d.y * d.y })
  const det = a * c - b * b
  if (Math.abs(det) < 1e-6) return walls.map((w) => w.length) // all one way: nothing to balance
  const lx = (c * gap.x - b * gap.y) / det
  const ly = (a * gap.y - b * gap.x) / det
  const fixed = walls.map((w, i) => w.length * (1 - (dirs[i]!.x * lx + dirs[i]!.y * ly)))
  return fixed.every((l) => l > 0) ? fixed : walls.map((w) => w.length)
}

function squareUp(corner: number): number {
  const c = ((corner % 360) + 360) % 360
  const square = [90, 180, 270].find((t) => Math.abs(c - t) <= SQUARE_SNAP_DEGREES)
  return square ?? Math.min(359, Math.max(1, Math.round(c)))
}

/** Positive when the points go clockwise on screen (y down). */
function signedArea(points: Point[]): number {
  return points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]!; return sum + p.x * q.y - q.x * p.y }, 0)
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6
const round4 = (n: number) => Math.round(n * 1e4) / 1e4
