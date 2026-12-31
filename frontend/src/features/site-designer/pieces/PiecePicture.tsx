import { useQuery } from '@tanstack/react-query'
import { State, Skeleton } from '../../../shared/ui'
import { formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import type { GlassStyle } from '../../design-library/designLibraryApi'
import { CountersPicture, RoomPicture } from '../easy/pictures'
import { levelKey, levelsOf, piecesOf, riseAt } from '../props/props'
import { baseTiers } from '../scene/bases'
import { levelOpenings, panelShapes } from '../scene/counter/region'
import { archOf, archPaths, hasOutline, hexInner, hexPoints, holeOf, isWallType, M, nicheBody, openingOf, outlinePath, unitParts, type UnitPart } from '../scene/geometry'
import { COUNTER_LOOK, makeLook, type Library, type ScenePart, type SceneUnit } from '../scene/look'
import { trayPlaces, traySize } from '../scene/trays'
import { getSiteDesign, getSiteDesignOptions, SITE_DESIGN_OPTIONS_KEY, siteDesignKey } from '../siteDesignsApi'
import styles from './Pieces.module.css'

// Tasks K.4 and K.6: a saved piece as a flat drawing from the front, made from its own numbers and colours. No 3D per card.

const PART: Partial<Record<UnitPart, ScenePart>> = { cabinet: 'cabinet', back: 'back', deck: 'deck', shelf: 'shelf', board: 'board', drawer: 'cabinet', handle: 'propMetal' }
/** A head and shoulders in a box of 1 × 1, its foot in the middle of the bottom edge. */
const BUST = 'M-0.14 -1 C-0.14 -0.72 -0.48 -0.7 -0.5 -0.47 C-0.5 -0.24 -0.24 -0.2 -0.2 0 H0.2 C0.24 -0.2 0.5 -0.24 0.5 -0.47 C0.48 -0.7 0.14 -0.72 0.14 -1 Z'

export function FrontPicture({ unit: u, glass, library }: { unit: SceneUnit; glass: GlassStyle; library: Library }) {
  const look = makeLook(library, null, COUNTER_LOOK)
  const picks: Partial<Record<ScenePart, number | null>> = { cabinet: u.cabinetColourId, shelf: u.shelfColourId, board: u.boardColourId, base: u.boardColourId, tray: u.boardColourId }
  const fill = (part: ScenePart, ...first: (number | null | undefined)[]) => ({ fill: look.paint(part, ...first, picks[part]).hex }) // the palette's own colours: data, not styling
  const lift = u.fromFloorMm ?? 0
  const y = (up: number) => -up // up from the piece's own bottom
  const box = (x: number, up: number, w: number, h: number) => ({ x: x - w / 2, y: y(up + h), width: Math.max(0, w), height: Math.max(0, h) })
  const [W, H, B] = [u.widthMm, u.heightMm, Math.min(u.baseHeightMm, u.heightMm)]

  const wall = isWallType(glass)
  const hexagon = wall && u.topShape === 'Hexagon'
  const niche = nicheBody(u, glass)
  const parts = niche ? [] : unitParts(u, glass).filter((p) => PART[p.part]).sort((a, b) => a.position[2] - b.position[2])
  const picture = look.backdrop(u.backdropId)
  const opening = openingOf(u, glass)
  const levels = levelsOf(u, glass)
  const arch = niche ? null : archOf(u, glass)
  const hole = niche ? [] : holeOf(u, glass)
  const pieces = u.placements.flatMap((p) => {
    const prop = library.props.find((x) => x.id === p.propId)
    const level = levels.find((l) => levelKey(l) === levelKey(p))
    return prop && level ? piecesOf(p, levels, prop).map((q) => ({ p, w: prop.lengthMm ?? 100, h: prop.heightMm ?? 100, x: q.x, z: q.z, up: level.y - lift + riseAt(level, q.z) + (q.raiseMm ?? 0) })) : []
  }).sort((a, b) => a.z - b.z)
  const tall = Math.max(H, ...pieces.map((q) => q.up + q.h)) // props on an open top
  const pad = Math.max(W, tall) * 0.05

  return (
    <svg viewBox={`${-W / 2 - pad} ${-tall - pad} ${W + 2 * pad} ${tall + 2 * pad}`}>
      {niche && <path className={styles.edge} style={fill('cabinet')} d={outlinePath(niche.outer, 0, y)} />}
      {hexagon && <path className={styles.edge} style={fill('cabinet')} d={outlinePath(hexPoints(W / 2, 0, H), 0, y)} />}
      {(niche || hexagon) && <path style={fill('back')} d={outlinePath(niche?.inner ?? hexInner(u), 0, y)} />}
      {hasOutline(u, glass) && <rect className={styles.edge} style={fill('cabinet')} {...box(0, 0, W, B)} />}
      {parts.map((p, i) => <rect key={i} className={p.part === 'cabinet' || p.part === 'drawer' ? styles.edge : undefined} style={fill(PART[p.part]!)} {...box(p.position[0] / M, p.position[1] / M - p.size[1] / M / 2, p.size[0] / M, p.size[1] / M)} />)}
      {!wall && u.glassHeightMm > 0 && <rect style={fill('lining')} opacity={0.55} {...box(0, B, W, Math.min(u.glassHeightMm, H - B))} />}
      {wall && picture && opening && !niche && !hexagon && <image href={look.files.backdrop(picture)} preserveAspectRatio="xMidYMid slice" {...box(0, opening.y0, opening.x1 - opening.x0, opening.y1 - opening.y0)} />}
      {(u.shelfLooks ?? []).flatMap((l) => levelOpenings(u, glass, l.shelf).flatMap((o, i) => {
        const own = l.backdropId === null ? null : look.backdrop(l.backdropId)
        const at = box((o.x0 + o.x1) / 2, o.y0 - lift, o.x1 - o.x0, o.y1 - o.y0)
        return [
          wall && !niche && !hexagon && l.backColourId !== null && <rect key={`c${l.shelf}.${i}`} style={fill('back', l.backColourId)} {...at} />,
          wall && !niche && !hexagon && own && <image key={`b${l.shelf}.${i}`} href={look.files.backdrop(own)} preserveAspectRatio="xMidYMid slice" {...at} />,
          ...panelShapes(o, l.backPanel, { unit: u, glass }).map((s, k) => {
            const [r, up, half] = [s.arch ? Math.min(s.widthMm / 2, s.heightMm) : 0, o.y0 - lift, s.widthMm / 2]
            const top = r ? `V${y(up + s.heightMm - r)} A${half},${r} 0 0 1 ${s.x + half},${y(up + s.heightMm - r)}` : `V${y(up + s.heightMm)} H${s.x + half}`
            return <path key={`p${l.shelf}.${i}.${k}`} className={styles.panel} style={fill('back', l.backColourId)} d={`M${s.x - half},${y(up)} ${top} V${y(up)} Z`} />
          }),
        ]
      }))}
      {parts.filter((p) => p.part === 'shelf').map((p, i) => <rect key={`s${i}`} style={fill('shelf')} {...box(p.position[0] / M, p.position[1] / M - p.size[1] / M / 2, p.size[0] / M, p.size[1] / M)} />)}
      {baseTiers(u, glass, u.bases ?? []).map((t, i) => <rect key={`t${i}`} className={styles.edge} style={fill('base')} {...box(t.x, t.bottom - lift, t.widthMm, t.heightMm)} />)}
      {(u.trays ?? []).flatMap((t, i) => trayPlaces(u, glass, t).map((q, k) => <rect key={`y${i}.${k}`} className={styles.edge} style={fill('tray')} {...box(q.x, q.y - lift, t.widthMm, traySize(t).heightMm)} />))}
      {pieces.map(({ p, w, h, x, up }, i) => (h >= w * 0.6
        ? <path key={`q${i}`} style={fill('propBody', p.bodyColourId)} d={BUST} transform={`translate(${x} ${y(up)}) scale(${w} ${h})`} />
        : <rect key={`q${i}`} style={fill('propBody', p.bodyColourId)} {...box(x, up, w, h)} rx={h / 4} />))}
      {arch && <path className={styles.edge} style={fill('cabinet')} d={archPaths(arch, -W / 2, y).corners} />}
      {hole.length > 0 && opening && (
        <path className={styles.edge} style={fill('cabinet')} fillRule="evenodd"
          d={`${outlinePath([{ x: opening.x0, y: opening.y0 }, { x: opening.x1, y: opening.y0 }, { x: opening.x1, y: opening.y1 }, { x: opening.x0, y: opening.y1 }], 0, y)} ${outlinePath(hole, 0, y)}`} />
      )}
      {!wall && u.glassHeightMm > 0 && <rect className={styles.pane} {...box(0, B, W, Math.min(u.glassHeightMm, H - B))} />}
    </svg>
  )
}

const usePiece = (id: number) => useQuery({ queryKey: siteDesignKey(id), queryFn: ({ signal }) => getSiteDesign(id, signal), staleTime: 60_000 })

/** A counter's size under its name, "150 × 105 × 50 cm": width, height, depth. From the design its picture has read; an empty line until then. */
export function CounterSize({ id }: { id: number }) {
  const lengthUnit = useLengthUnit()
  const u = usePiece(id).data?.freeUnits[0]
  return (
    <span className={styles.meta}>
      {u ? <><span className="sr-only">Width, height, depth: </span>{formatSize([u.widthMm, u.heightMm, u.depthMm], lengthUnit)}</> : '\u00a0'}
    </span>
  )
}

/**
 * A saved counter from the front, or a shop from above, by its number. The list has no sizes, so each picture reads its design once and
 * then keeps it. shortcut: one request a card, 12 a page; a small drawing from the server when lists get long.
 */
export function DesignPicture({ id }: { id: number }) {
  const { data: d, isLoadingError } = usePiece(id)
  const { data: options, isLoadingError: failed } = useQuery({ queryKey: SITE_DESIGN_OPTIONS_KEY, queryFn: ({ signal }) => getSiteDesignOptions(signal) })
  if (isLoadingError || failed) return <State title="No picture" className={styles.noPicture} />
  if (!d || !options) return <Skeleton height="100%" />
  const unit = d.freeUnits[0]
  if (d.isCounter && unit) return <FrontPicture unit={unit} glass={options.unitTypes.find((t) => t.id === unit.unitTypeId)?.glass ?? 'Front'} library={options} />
  const door = (w: (typeof d.walls)[number]) => w.openings.find((o) => o.type === 'Entrance' || o.type === 'Door') ?? null
  return d.walls.length ? <RoomPicture walls={d.walls.map((w) => ({ ...w, entrance: door(w) }))} /> : <CountersPicture count={Math.min(4, d.freeUnits.length)} />
}
