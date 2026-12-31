import type { RefObject } from 'react'
import { useMemo, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Vector3 } from 'three'
import { formatLength, type LengthUnit } from '../../../../shared/length/lengthUnit'
import type { GlassStyle } from '../../../design-library/designLibraryApi'
import type { GroupHit } from '../drag'
import { M, NICHE_FRAME, nicheBoxes, turnAbout } from '../geometry'
import { boxesOf, poseOf } from '../landing'
import type { Library, SceneUnit } from '../look'
import { turnText } from '../../counter/names'
import { PHONE_PX } from './stage'
import type { Turning } from './TurnHandle'
import { levelRegion, levelStage, ringOf, shelfOfThing } from './region'

const H = 24
const AWAY_PX = 18
interface Tag { x0: number; x1: number; y0: number; y1: number }
const meet = (a: Tag, b: Tag | null) => !!b && a.x0 < b.x1 + 4 && b.x0 < a.x1 + 4 && a.y0 < b.y1 + 4 && b.y0 < a.y1 + 4

/** Keeps the size lines, the chosen thing's name and the shelf grips (drawn as SVG over the picture) on the counter as it turns. */
export function Marks({ marks, unit, target, glass, open, chosen, called, library, lengthUnit, levelName, turning, handleRef }: {
  marks: RefObject<SVGSVGElement | null>
  /** As drawn now; the words tell the sizes it is going to. */
  unit: SceneUnit
  target: SceneUnit
  glass: GlassStyle
  open: number | null
  chosen: GroupHit | null
  called: string
  library: Library
  lengthUnit: LengthUnit
  levelName?: (shelf: number) => string
  turning: Turning | null
  /** Task K.3: the turn button, there only when the chosen thing can be turned. */
  handleRef: RefObject<HTMLButtonElement | null>
}) {
  const [v] = useState(() => new Vector3())
  const boxes = useMemo(() => nicheBoxes(unit, glass), [unit, glass])
  /** Everything standing on the open level: the chosen thing's name goes where it covers none of it. */
  const standing = useMemo(() => {
    if (open === null || !chosen) return []
    const hits: GroupHit[] = [
      ...unit.placements.flatMap((p, placement) => Array.from({ length: p.quantity }, (_, piece) => ({ ...chosen, base: undefined, tray: undefined, placement, piece }))),
      ...(unit.trays ?? []).map((_, tray) => ({ ...chosen, base: undefined, placement: undefined, piece: undefined, tray })),
      ...(unit.bases ?? []).map((_, base) => ({ ...chosen, tray: undefined, placement: undefined, piece: undefined, base })),
    ]
    return hits.filter((h) => shelfOfThing(unit, h) === open).flatMap((h) => boxesOf(unit, glass, library.props, h))
  }, [unit, glass, library.props, open, chosen])
  useFrame(({ camera, size }) => {
    const svg = marks.current
    if (!svg) return
    const phone = size.width < PHONE_PX
    camera.updateMatrixWorld()
    const px = (x: number, y: number, z: number) => {
      v.set(x * M, y * M, z * M).project(camera)
      return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height }
    }
    const show = (g: SVGGElement | null, on: boolean) => { if (g) g.style.display = on ? '' : 'none' }
    const place = (x: number, y: number, text: string): Tag & { mid: number } => {
      const w = text.length * 8 + 16
      const mid = Math.min(size.width - w / 2 - 4, Math.max(w / 2 + 4, x))
      const top = Math.min(size.height - H - 2, Math.max(2, y - H / 2))
      return { x0: mid - w / 2, x1: mid + w / 2, y0: top, y1: top + H, mid }
    }
    const write = (g: SVGGElement, tag: Tag & { mid: number }, text: string) => {
      const [rect, words] = [g.querySelector('rect')!, g.querySelector('text')!]
      rect.setAttribute('x', String(tag.x0)); rect.setAttribute('y', String(tag.y0)); rect.setAttribute('width', String(tag.x1 - tag.x0))
      words.setAttribute('x', String(tag.mid)); words.setAttribute('y', String(tag.y0 + 17))
      if (words.textContent !== text) words.textContent = text
    }

    const name = svg.querySelector<SVGGElement>('[data-name]')
    const [b] = open !== null && chosen ? boxesOf(unit, glass, library.props, chosen) : []
    show(name, !!b)
    const taken: Tag[] = []
    const knob = handleRef.current
    if (knob) knob.style.visibility = b ? 'visible' : 'hidden'
    if (b && knob) {
      const ring = ringOf(b)
      // It goes along the ring with the finger, and back to the front when let go; never outside the picture or behind the thing.
      const gone = turning ? (((turning.at.degrees - turning.from + 540) % 360) - 180) * (Math.PI / 180) : 0
      const a = Math.min(1.3, Math.max(-1.3, -gone))
      const [mid, side, spot] = [px(ring.x, b.y0, ring.z), px(ring.x + ring.r, b.y0, ring.z), px(ring.x + ring.r * Math.sin(a), b.y0, Math.min(ring.z + ring.r * Math.cos(a), unit.depthMm / 2 + 60))]
      const [x, y] = [Math.min(size.width - 28, Math.max(28, spot.x)), Math.min(size.height - 82, spot.y + 30)]
      knob.style.transform = `translate(${x}px, ${y}px)`
      knob.dataset.reach = String(Math.max(60, side.x - mid.x))
      taken.push({ x0: x - 26, x1: x + 26, y0: y - 26, y1: y + 26 })
    }
    if (b && name) {
      const seen = (t: typeof b): Tag => {
        const k = t.turned // as it really stands
        const foot = k ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => turnAbout(k, k.x + (a! * k.widthMm) / 2, k.z + (c! * k.depthMm) / 2)) : [t.x0, t.x1].flatMap((x) => [t.z0, t.z1].map((z) => ({ x, z })))
        const at = foot.flatMap((f) => [t.y0, t.y1].map((y) => px(f.x, y, f.z)))
        const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)]
        return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
      }
      const degrees = poseOf(unit, glass, library.props, chosen!).turn
      const text = turning ? [turnText(degrees), turning.at.why].filter(Boolean).join(' · ') : [called, degrees ? turnText(degrees) : ''].filter(Boolean).join(' · ')
      const [own, others] = [seen(b), [...standing.map(seen), ...taken]]
      const [mid, half] = [(own.x0 + own.x1) / 2, (text.length * 8 + 16) / 2 + 8]
      // Below it, above it or beside it, else in front of the whole shelf, where nothing stands.
      const edge = px((b.x0 + b.x1) / 2, levelStage(unit, glass, open!)?.y0 ?? b.y0, unit.depthMm / 2)
      const spots = [place(mid, own.y1 + H, text), place(mid, own.y0 - H, text), place(own.x1 + half, (own.y0 + own.y1) / 2, text), place(own.x0 - half, (own.y0 + own.y1) / 2, text)]
      const tag = spots.find((p) => !others.some((o) => meet(p, o))) ?? place(edge.x, Math.max(edge.y, own.y1) + H, text)
      write(name, tag, text)
      taken.push(tag)
    }

    const [r, now] = open === null ? [null, null] : [levelRegion(target, glass, open), levelRegion(unit, glass, open)]
    const s = open === null ? null : levelStage(unit, glass, open)
    const [bottom, left, right, front] = now && s ? [s.y0, now.x0, now.x1, now.z1] : [unit.fromFloorMm ?? 0, -unit.widthMm / 2, unit.widthMm / 2, unit.depthMm / 2]
    const [wide, high] = [svg.querySelector<SVGGElement>('[data-size=wide]'), svg.querySelector<SVGGElement>('[data-size=high]')]
    const hang = svg.querySelector<SVGGElement>('[data-size=floor]')
    show(hang, open === null && !!unit.fromFloorMm)
    let widthTag: Tag | null = null
    if (wide) {
      const [a, c] = [px(left, bottom, front), px(right, bottom, front)]
      const y = [a.y + AWAY_PX, c.y + AWAY_PX] as const
      wide.querySelector('path')!.setAttribute('d', `M${a.x} ${y[0] - 5}v10M${a.x} ${y[0]}L${c.x} ${y[1]}m0-5v10`)
      const text = formatLength(Math.round(r ? r.x1 - r.x0 : target.widthMm), lengthUnit)
      const tag = along(a.x, y[0], c.x, y[1], text)
      widthTag = tag
      write(wide, tag, text)
    }
    /** An upright size line at x, from one height to another. */
    const upright = (g: SVGGElement, x: number, from: number, to: number, mm: number, away = AWAY_PX) => {
      const [a, c] = [px(x, from, front), px(x, to, front)]
      const [ax, cx] = [a.x + away, c.x + away]
      if (!away && widthTag && cx > widthTag.x0 && cx < widthTag.x1) c.y = Math.min(a.y, Math.max(c.y, widthTag.y1 + 3)) // the height above the floor begins under the width, not through it
      g.querySelector('path')!.setAttribute('d', `M${ax - 5} ${a.y}h10M${ax} ${a.y}L${cx} ${c.y}m-5 0h10`)
      const text = formatLength(Math.round(mm), lengthUnit)
      const wide = text.length * 8 + 16
      if (phone && away) { // beside the cabinet, or over the line where there is no room beside it
        const tag = ax + 6 + wide < size.width ? place(ax + 6 + wide / 2, (a.y + c.y) / 2, text) : place(ax, Math.min(a.y, c.y) - H, text)
        taken.push(tag)
        write(g, tag, text)
      } else write(g, along(ax, a.y, cx, c.y, text), text)
    }
    if (hang && open === null && unit.fromFloorMm) upright(hang, 0, 0, unit.fromFloorMm, target.fromFloorMm!, 0)
    if (high) {
      const [from, to] = now ? [now.y0, now.y1] : [unit.fromFloorMm ?? 0, (unit.fromFloorMm ?? 0) + unit.heightMm]
      upright(high, open === null ? unit.widthMm / 2 : right, from, to, r ? r.y1 - r.y0 : target.heightMm)
    }
    /** In the middle of its line, or further along it when the chosen thing's name or another size is there. */
    function along(x0: number, y0: number, x1: number, y1: number, text: string) {
      const spots = [0.5, 0.2, 0.8, 0, 1].map((t) => place(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, text))
      const tag = spots.find((p) => !taken.some((q) => meet(p, q))) ?? spots[0]!
      taken.push(tag)
      return tag
    }

    // Task K.5: a box's name stands on the frame under it, where it covers nothing; none when the frame is too thin for it.
    if (levelName) svg.querySelectorAll<SVGGElement>('[data-box]').forEach((g) => {
      const c = boxes.find((q) => q.shelf === Number(g.dataset.box))
      const lift = unit.fromFloorMm ?? 0
      const [low, high] = c ? [px((c.x0 + c.x1) / 2, c.y0 + lift - NICHE_FRAME, unit.depthMm / 2), px((c.x0 + c.x1) / 2, c.y0 + lift, unit.depthMm / 2)] : []
      const room = low && high ? low.y - high.y : 0
      show(g, room >= 13)
      if (!low || !high || room < 13) return
      const words = g.querySelector('text')!
      words.style.fontSize = `${Math.min(14, room * 0.8)}px`
      words.setAttribute('x', String(low.x)); words.setAttribute('y', String((low.y + high.y) / 2 + Math.min(14, room * 0.8) * 0.36))
      const text = levelName(c!.shelf)
      if (words.textContent !== text) words.textContent = text
    })

    svg.querySelectorAll<SVGGElement>('[data-grip]').forEach((g) => {
      const edge = levelRegion(unit, glass, Number(g.dataset.grip))
      show(g, !!edge)
      if (!edge) return
      const at = px(phone ? -unit.widthMm / 2 : 0, edge.y0 - 6, edge.z1)
      g.setAttribute('transform', `translate(${at.x} ${at.y})${phone ? ' scale(0.6)' : ''}`)
    })
  })
  return null
}
