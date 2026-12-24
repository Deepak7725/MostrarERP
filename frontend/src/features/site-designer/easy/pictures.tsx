import type { DesignTheme } from '../../design-library/designLibraryApi'
import { tracePlan } from '../plan/plan'
import type { RoomWall } from '../plan/rooms'
import { M, unitParts, type UnitPart } from '../scene/geometry'
import { makeLook, type Library } from '../scene/look'
import type { UnitTypeOption } from '../siteDesignsApi'
import styles from './pictures.module.css'

// Task F.53: the small drawings on the picture tiles, made from the same numbers as the 3D view, so a unit type the Owner adds
// or changes in the Design library has its own picture at once.

const PART: Partial<Record<UnitPart, string>> = { cabinet: styles.cabinet, back: styles.back, shelf: styles.shelf, board: styles.shelf, glass: styles.glass, drawer: styles.drawer, handle: styles.shelf, light: styles.light }
/** Every unit in the same frame (mm), so a counter looks low and a niche looks small and hung. */
const [FRAME_W, FRAME_H] = [2100, 2450]

/** A unit type from the front. */
export function UnitPicture({ type: t }: { type: UnitTypeOption }) {
  const up = t.fromFloorMm ?? 0
  const parts = unitParts({ ...t, shelfHeights: t.shelfHeights, boardCount: 0, boardLengthMm: null, boardWidthMm: null, topShape: 'Flat' }, t.glass).filter((p) => PART[p.part])
  const width = Math.max(FRAME_W, t.widthMm)
  const height = Math.max(FRAME_H, up + t.heightMm)
  const round = t.shape === 'Circle' || t.shape === 'Oval' || t.shape === 'Pill'
  return (
    <svg viewBox={`${-width / 2} ${-height} ${width} ${height + 60}`} preserveAspectRatio="xMidYMax meet">
      {parts.sort((a, b) => a.position[2] - b.position[2]).map((p, i) => {
        const [w, h] = [p.size[0] / M, p.size[1] / M]
        return <rect key={i} className={PART[p.part]} x={p.position[0] / M - w / 2} y={-(p.position[1] / M + up) - h / 2} width={w} height={h} rx={round ? 120 : 0} />
      })}
      <line className={styles.floor} x1={-width / 2} x2={width / 2} y1={30} y2={30} />
    </svg>
  )
}

/** A room from above, the street at the bottom; `within` (mm) = the biggest room beside it, so a bigger one looks bigger. */
export function RoomPicture({ walls, within }: { walls: Pick<RoomWall, 'lengthMm' | 'cornerDegrees' | 'entrance'>[]; within?: number }) {
  const { points, bounds } = tracePlan(walls)
  const side = Math.max(within ?? 0, bounds.maxX - bounds.minX, (bounds.maxY - bounds.minY) * 1.4)
  const [cx, cy] = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2]
  return (
    <svg viewBox={`${cx - side * 0.55} ${cy - side * 0.4} ${side * 1.1} ${side * 0.8}`}>
      <polygon className={styles.room} points={points.map((p) => `${p.x},${p.y}`).join(' ')} vectorEffect="non-scaling-stroke" />
      {walls.map((w, i) => {
        if (!w.entrance) return null
        const [a, b] = [points[i]!, points[i + 1]!]
        const at = (mm: number) => ({ x: a.x + ((b.x - a.x) * mm) / w.lengthMm, y: a.y + ((b.y - a.y) * mm) / w.lengthMm })
        const [p, q] = [at(w.entrance.fromLeftMm), at(w.entrance.fromLeftMm + w.entrance.widthMm)]
        return <line key={i} className={styles.door} x1={p.x} y1={p.y} x2={q.x} y2={q.y} vectorEffect="non-scaling-stroke" />
      })}
    </svg>
  )
}

/** So many counters on the floor; 0 = none. */
export function CountersPicture({ count }: { count: number }) {
  return (
    <svg viewBox="0 0 100 60">
      <rect className={styles.room} x="4" y="4" width="92" height="52" vectorEffect="non-scaling-stroke" />
      {Array.from({ length: count }, (_, k) => {
        const inRow = count > 2 && k >= 2 ? count - 2 : Math.min(2, count)
        const x = 50 + ((k % 2) - (inRow - 1) / 2) * 38
        return <rect key={k} className={styles.counter} x={x - 15} y={(count > 2 ? (k < 2 ? 20 : 40) : 30) - 6} width="30" height="12" rx="2" />
      })}
    </svg>
  )
}

const NECK = 'M-6 0 L-6 -3 L-2 -5 L-2 -10 L2 -10 L2 -5 L6 -3 L6 0 Z'
/** Shelves with nothing, one kind or several kinds of props. */
export function PropsPicture({ kind }: { kind: 'None' | 'Same' | 'Mixed' }) {
  return (
    <svg viewBox="0 0 100 60">
      {[28, 54].map((y, row) => (
        <g key={y}>
          <line className={styles.board} x1="12" x2="88" y1={y} y2={y} vectorEffect="non-scaling-stroke" />
          {kind !== 'None' && [24, 41, 59, 76].map((x, k) => (kind === 'Mixed' && (k + row) % 2
            ? <circle key={x} className={styles.prop2} cx={x} cy={y - 6} r="5" />
            : <path key={x} className={styles.prop} d={NECK} transform={`translate(${x} ${y}) scale(1.6)`} />))}
        </g>
      ))}
    </svg>
  )
}

/** A corner of a shop in a theme's own colours: wall, floor, a cabinet with its back panel, pillar and a prop. */
export function ThemePicture({ theme, library }: { theme: Pick<DesignTheme, 'id'> | null; library: Library }) {
  const look = makeLook(library, theme?.id ?? null)
  const hex = (part: Parameters<typeof look.paint>[0]) => ({ fill: look.paint(part).hex }) // the palette's own colours: data, not styling
  return (
    <svg viewBox="0 0 100 60" preserveAspectRatio="xMidYMid slice">
      <rect width="100" height="44" style={hex('wall')} />
      <rect y="44" width="100" height="16" style={hex('floor')} />
      <rect x="22" y="8" width="56" height="42" style={hex('cabinet')} />
      <rect x="26" y="12" width="48" height="24" style={hex('back')} />
      <rect x="78" y="8" width="5" height="42" style={hex('pillar')} />
      {[38, 50, 62].map((x) => <path key={x} d={NECK} transform={`translate(${x} 35) scale(1.5)`} style={hex('propBody')} />)}
      <rect x="26" y="35" width="48" height="2" style={hex('shelf')} />
    </svg>
  )
}
