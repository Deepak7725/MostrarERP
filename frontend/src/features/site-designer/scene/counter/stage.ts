import type { Region } from './region'

// Task K.2a: the plain maths of the one-counter picture: where the camera stands, how sizes and pieces move, the dark colours.

export const FOV = 26
/** A picture narrower than this (px) is a phone's: small shelf handles at the cabinet's edge, sizes beside it. */
export const PHONE_PX = 480
/** Where the camera looks from (radians): always the same gentle turn from the right; the open level from slightly higher. */
export const HOME = { whole: { yaw: 0.26, pitch: 0.1 }, open: { yaw: 0.2, pitch: 0.26 } }
/** A glass counter is looked down into, as across it in the shop. */
export const HOME_GLASS = { whole: { yaw: 0.26, pitch: 0.3 }, open: { yaw: 0.1, pitch: 0.7 } }

/** A row of a Dikko board hangs flat against the back: seen from the front. */
export const HOME_ROW = { whole: HOME.whole, open: { yaw: 0.09, pitch: 0.05 } }

/** A niche or a box of a niche case has a roof: seen from less high, or it hides the back. */
export const HOME_NICHE = { whole: HOME.whole, open: { yaw: 0.2, pitch: 0.13 } }

/** Camera and target (metres) that show the whole box; `roomX` and `roomY` = the share of the picture it may take. */
export function stageView(box: Region, aspect: number, { yaw, pitch }: { yaw: number; pitch: number }, roomX: number, roomY: number) {
  const [x, y, z] = [(box.x0 + box.x1) / 2000, (box.y0 + box.y1) / 2000, (box.z0 + box.z1) / 2000]
  const d = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)] as const
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)] as const
  const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)] as const
  const tan = Math.tan((FOV * Math.PI) / 360)
  let far = 0.3
  for (const cx of [box.x0, box.x1]) for (const cy of [box.y0, box.y1]) for (const cz of [box.z0, box.z1]) {
    const p = [cx / 1000 - x, cy / 1000 - y, cz / 1000 - z] as const
    const on = (a: readonly [number, number, number]) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2]
    far = Math.max(far, on(d) + Math.max(Math.abs(on(right)) / (tan * aspect * roomX), Math.abs(on(up)) / (tan * roomY)))
  }
  return { far, position: [x + d[0] * far, y + d[1] * far, z + d[2] * far] as const, target: [x, y, z] as const }
}

/** Sizes on their way to new ones (about 0.3 s, however fast a slider goes); `to` itself once there. */
export function easeSizes(now: number[], to: number[], seconds: number): number[] {
  if (now.length !== to.length) return to
  const k = 1 - Math.exp(-seconds * 14)
  const next = now.map((v, i) => v + (to[i]! - v) * k)
  return next.every((v, i) => Math.abs(v - to[i]!) < 0.5) ? to : next
}

export const smooth = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u) }

/** A piece coming down (t 0 to 1): how far above its place still (metres) and how big; a small bounce, as on the website. */
export function drop(t: number): { lift: number; scale: number } {
  if (t <= 0) return { lift: 0, scale: 0 }
  if (t >= 1) return { lift: 0, scale: 1 }
  return { lift: (1 - t) * 0.12, scale: Math.min(1.06, Math.max(0.001, 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2)) }
}

export interface Thing {
  /** What it is, whatever its colours: only the same kind can be the same piece. */
  kind: string
  level: number | null
  x: number
  y: number
  z: number
}

/**
 * Which piece of before each piece of now is (null = it just came), and which are gone. By place, never by number: a shelf put
 * in between renumbers everything above it. First what stands in the same spot, then right above or below it (its shelf
 * moved), then the nearest on the same level (a row spread anew).
 */
export function matchThings(before: Thing[], now: Thing[]): { from: (number | null)[]; gone: number[] } {
  const from: (number | null)[] = now.map(() => null)
  const free = new Set(before.keys())
  const byKind = new Map<string, number[]>()
  before.forEach((b, i) => byKind.set(b.kind, [...(byKind.get(b.kind) ?? []), i]))
  const pass = (cost: (a: Thing, b: Thing) => number | null) => {
    const pairs = now.flatMap((n, j) => (from[j] !== null ? [] : (byKind.get(n.kind) ?? []).flatMap((i) => {
      const c = free.has(i) ? cost(before[i]!, n) : null
      return c === null ? [] : [{ i, j, c }]
    }))).sort((a, b) => a.c - b.c)
    for (const { i, j } of pairs) {
      if (from[j] !== null || !free.has(i)) continue
      from[j] = i
      free.delete(i)
    }
  }
  const flat = (a: Thing, b: Thing) => Math.hypot(a.x - b.x, a.z - b.z)
  pass((a, b) => (flat(a, b) < 0.003 && Math.abs(a.y - b.y) < 0.003 ? 0 : null))
  pass((a, b) => (flat(a, b) < 0.003 ? Math.abs(a.y - b.y) : null))
  pass((a, b) => (a.level === b.level ? Math.hypot(flat(a, b), a.y - b.y) : null))
  return { from, gone: [...free] }
}

/** The stage behind a counter of this colour: always dark, only tinted (light middle, room, edge). */
export function stageColours(hex: string): [string, string, string] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)]
  const c = hi - lo
  const l = (hi + lo) / 2
  const hue = !c ? 0 : hi === r ? (((g - b) / c) + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4
  const s = !c ? 0 : Math.min(0.42, c / (1 - Math.abs(2 * l - 1)))
  const at = (light: number, sat: number) => `hsl(${Math.round(hue * 60)}, ${Math.round(sat * 100)}%, ${light}%)`
  // Pale and wooden colours only warm the dark a little: brown walls would swallow a wooden counter.
  const own = l > 0.55 ? s * 0.35 : s
  return [at(33, own), at(16, own), at(6, own)]
}
