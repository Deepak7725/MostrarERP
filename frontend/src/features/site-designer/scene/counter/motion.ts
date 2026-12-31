import { Color, Matrix4, Vector3, type MeshStandardMaterial } from 'three'
import type { GroupHit } from '../drag'
import type { PieceMotion } from '../pieceMotion'
import { drop, matchThings, smooth, type Thing } from './stage'

const [DROP_MS, GLIDE_MS, FADE_MS, RISE_MS] = [450, 300, 500, 550]
export const LEAVE_MS = 250

/** A thing of the counter, with where it is in the lists now. */
export interface Placed extends Thing {
  hit: GroupHit
  /** Trays in a group: one more of them drops the group again. */
  count?: number
}

const keyOf = (h: GroupHit) => (h.base !== undefined ? `b${h.base}` : h.tray !== undefined ? `t${h.tray}` : `p${h.placement}.${h.piece}`)

interface Going {
  /** Null until it is first drawn: its model may still be on its way. */
  start: number | null
  delay: number
  /** Gliding from there (metres beside its place); null = dropping in. */
  from: Vector3 | null
}

/** What moves in the one-counter picture. `wake` asks for another picture: nothing is drawn while all is at rest. */
export function counterMotion(wake: () => void) {
  let now = 0
  let calm = false
  let stirred = false
  let going = new Map<string, Going>()
  const worn = new Map<string, MeshStandardMaterial>()
  const fades = new Map<MeshStandardMaterial, { from: Color; since: number }>()
  const [out, by] = [new Matrix4(), new Vector3()]
  const stir = () => {
    stirred = true
    wake()
  }
  const motion: PieceMotion = {
    moving: () => going.size > 0,
    at: (hit, spot, ready) => {
      const g = going.get(keyOf(hit))
      if (!g) return spot
      if (g.start === null && ready) g.start = now + g.delay
      const t = g.start === null ? 0 : (now - g.start) / (g.from ? GLIDE_MS : DROP_MS)
      if (g.start !== null) stir()
      out.copy(spot)
      if (g.from) {
        const left = 1 - smooth(t)
        out.elements[12] += g.from.x * left
        out.elements[13] += g.from.y * left
        out.elements[14] += g.from.z * left
        return out
      }
      const { lift, scale } = drop(t)
      out.scale(by.setScalar(scale))
      out.elements[13] += lift
      return out
    },
    wear: (role, m) => {
      const was = worn.get(role)
      if (was === m) return
      worn.set(role, m)
      const own = (m.userData.own ??= m.color.clone()) as Color
      if (!was || calm || was.color.equals(own)) return
      m.color.copy(was.color)
      fades.set(m, { from: was.color.clone(), since: performance.now() })
      wake()
    },
    risen: (since) => {
      const t = calm ? 1 : (now - since) / RISE_MS
      if (t < 1) stir()
      return smooth(t)
    },
  }
  return {
    motion,
    setCalm: (v: boolean) => { calm = v },
    /** At the start of each picture; true when shadows have to be drawn again. */
    tick: (time: number) => {
      now = time
      for (const [key, g] of going) if (g.start !== null && now - g.start >= (g.from ? GLIDE_MS : DROP_MS)) going.delete(key)
      for (const [m, f] of fades) {
        const t = (now - f.since) / FADE_MS
        m.color.lerpColors(f.from, m.userData.own as Color, smooth(t))
        if (t >= 1) fades.delete(m)
        else wake()
      }
      const redraw = stirred
      stirred = false
      return redraw
    },
    /**
     * The counter holds other things than before: new ones drop in, the others glide to where they stand now (`still`: they were
     * put there by hand). Null before = the counter just opened: everything comes, from the middle outwards. Returns the props that are gone.
     */
    change: (before: Placed[] | null, next: Placed[], still: boolean): number[] => {
      const { from, gone } = matchThings(before ?? [], next)
      const then = going
      going = new Map()
      if (calm) return []
      const isRow = (t: Placed) => t.hit.placement === undefined
      // A base or a group of trays made bigger is still the same one: they only come when there are more of them.
      const same = (t: Placed) => before?.find((b) => keyOf(b.hit) === keyOf(t.hit))
      const more = (t: Placed) => {
        const all = (list: Placed[]) => list.filter((b) => (b.hit.base === undefined) === (t.hit.base === undefined) && isRow(b)).length
        return all(next) > all(before ?? [])
      }
      let late = 0
      next.forEach((t, j) => {
        const i = from[j]
        const key = keyOf(t.hit)
        if (i == null || (t.count ?? 0) > (before![i]!.count ?? 0)) {
          if (before && isRow(t) && !more(t) && !((t.count ?? 0) > (same(t)?.count ?? 0))) return
          going.set(key, { start: null, delay: before ? Math.min(300, 40 * late++) : Math.min(1200, Math.abs(t.x) * 700 + (isRow(t) ? 0 : 150)), from: null })
          return
        }
        const was = then.get(keyOf(before![i]!.hit))
        if (was && !was.from) going.set(key, was) // still dropping
        else if (!still && !isRow(t)) {
          const off = new Vector3(before![i]!.x - t.x, before![i]!.y - t.y, before![i]!.z - t.z)
          if (off.length() > 0.002) going.set(key, { start: null, delay: 0, from: off })
        }
      })
      return gone
    },
  }
}
export type CounterMotion = ReturnType<typeof counterMotion>
