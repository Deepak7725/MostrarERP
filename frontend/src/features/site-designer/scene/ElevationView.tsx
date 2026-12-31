import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { baseTiers, fromLeftOf, propsAfterMove } from './bases'
import { trayPlaces, traySize } from './trays'
import { Trash2 } from 'lucide-react'
import { Button, Field, Select } from '../../../shared/ui'
import { mm } from '../plan/plan'
import {
  levelAt, levelKey, levelsOf, movePiece, riseAt, piecesOf, propName, removePiece, swapPiece, type Level, type PieceRef, type Placement,
} from '../props/props'
import type { UnitTypeOption } from '../siteDesignsApi'
import { dimensionChain } from './elevation'
import {
  archOf, archPaths, nicheCells, railHeights, DRAWER_GAP, drawersFit, hexHalfWidthAt, hexInner, hexPoints, holeOf, innerWidth, isWallType, LIGHT_BELOW, litAt, realShelves, MAX_DRAWERS, openingOf, outlinePath, PANEL,
} from './geometry'
import { levelOpenings, panelShapes } from './counter/region'
import type { Library, SceneUnit, SceneWall } from './look'
import { pressAt, slidFrom, useTouchDrag, type Press } from '../plan/touchDrag'
import styles from './ElevationView.module.css'
import { count } from '../../../shared/lib/count'

/** Arrow keys move a picked piece this much (mm). */
const KEY_STEP = 10

/** A picked piece: wall unit number and the piece. */
interface Picked {
  unit: number
  ref: PieceRef
}

/**
 * Wall elevation (task D.4): pick a wall and see it drawn to scale from the front, with each unit's width and the
 * pillars in mm underneath, base and glass lines, shelves, unit codes and names above, and openings dashed.
 * Decided 27 Nov 2026: one wall at a time, picked from a list.
 *
 * Props (task D.5): every piece is drawn on its level. In the editor (onPlacements given) a piece can be tapped to swap or
 * remove it, dragged along its level or onto another shelf, or moved with the arrow keys once picked. Task E.8c: a base can
 * be dragged along the deck (a sub-base along its base's top; props on it go with it), and a prop dropped on a base's top.
 */
export function ElevationView({ walls, library, unitTypes, onPlacements, onMoveBase, emptyAction }: {
  walls: SceneWall[]
  library: Library
  unitTypes: UnitTypeOption[]
  /** The editor: new placements for unit `unit` of wall `wall`. Leave out for a read-only drawing. */
  onPlacements?: (wall: number, unit: number, next: Placement[]) => void
  /** Task E.8c: base `base` (0…) of a unit moved by hand to `fromLeftMm`, with the unit's props after the move. */
  onMoveBase?: (wall: number, unit: number, base: number, fromLeftMm: number, placements: Placement[]) => void
  /** The editor: a button under the message while there are no walls. */
  emptyAction?: ReactNode
}) {
  const [picked, setPicked] = useState(0)
  const [piece, setPiece] = useState<Picked | null>(null)
  const [drag, setDrag] = useState<{ x: number; y: number; press: Press; moved: boolean } | null>(null)
  const [baseDrag, setBaseDrag] = useState<{ unit: number; base: number; from: number; dx: number; press: Press } | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const index = Math.min(picked, Math.max(0, walls.length - 1))
  const wall = walls[index]
  useTouchDrag(svg, !!wall && wall.lengthMm > 0 && wall.heightMm > 0)
  if (!wall || !(wall.lengthMm > 0) || !(wall.heightMm > 0)) {
    return <div className={styles.wrap}><p className={styles.empty}>Add a wall with its length and height to see its elevation.</p>{!wall && <div>{emptyAction}</div>}</div>
  }

  const [L, H] = [wall.lengthMm, wall.heightMm]
  const fs = Math.max(60, Math.max(L, H) / 55) // text size in mm, so labels stay readable on long walls
  const pad = fs * 2
  const below = fs * 4.5
  const y = (up: number) => H - up // SVG y runs down; the drawing's height runs up from the floor
  const chain = dimensionChain(L, wall.units)
  const editable = !!onPlacements
  const glassOf = (u: SceneUnit) => unitTypes.find((t) => t.id === u.unitTypeId)?.glass ?? 'Front'
  // Task D.14: a mirror back (two glints in its top-left corner), as on the wall elevation PDF.
  const mirrorMark = (u: SceneUnit, yu: (up: number) => number) => {
    if (!u.mirrorBack) return null
    const centre = u.fromLeftMm + u.widthMm / 2
    if (u.topShape === 'Hexagon' && isWallType(glassOf(u))) return <path className={styles.mirror} d={outlinePath(hexInner(u), centre, yu)} />
    const o = openingOf(u, glassOf(u))
    if (!o) return null
    const k = Math.min(o.x1 - o.x0, o.y1 - o.y0) * 0.2
    return (
      <>
        <rect className={styles.mirror} x={centre + o.x0} y={yu(o.y1)} width={o.x1 - o.x0} height={o.y1 - o.y0} />
        {[0.3, 0.9].map((f) => (
          <line key={f} className={styles.glint} x1={centre + o.x0 + k * f} y1={yu(o.y1 - k * (f + 0.9))} x2={centre + o.x0 + k * (f + 0.9)} y2={yu(o.y1 - k * f)} />
        ))}
      </>
    )
  }
  // Task D.14: light strips (under each shelf and the top of the opening) and drawers on the base.
  const fittingLines = (u: SceneUnit, yu: (up: number) => number) => {
    const glass = glassOf(u)
    const hexagon = u.topShape === 'Hexagon' && isWallType(glass)
    const centre = u.fromLeftMm + u.widthMm / 2
    const B = u.baseHeightMm
    const half = (up: number) => (hexagon ? hexHalfWidthAt(u, up) : u.widthMm / 2) - PANEL
    // Task K.2: the strip above a level belongs to that level, which may have its own answer.
    const shelves = realShelves(u)
    const lights = shelves.flatMap((h, i) => (litAt(u, i) ? [{ y: B + h - LIGHT_BELOW, half: half(B + h) }] : []))
    const top = hexagon ? null : (openingOf(u, glass)?.y1 ?? (u.glassHeightMm > 0 ? B + u.glassHeightMm : null))
    if (litAt(u, shelves.length) && top !== null) lights.push({ y: top - LIGHT_BELOW, half: u.widthMm / 2 - PANEL })
    const n = !hexagon && drawersFit(u.drawerCount ?? 0, B) ? Math.min(MAX_DRAWERS, u.drawerCount ?? 0) : 0
    const fw = u.widthMm / Math.max(1, n)
    const hw = Math.min(120, fw * 0.4)
    const hy = B - Math.min(50, B * 0.3)
    // Task D.15: a tilted tray as one band, steps as risers (tallest at the back drawn first), as on the PDF.
    const slope = hexagon ? null : levelsOf(u, glass)[0]?.slope
    const inner = innerWidth(u, glass)
    const steps = slope ? Math.max(1, slope.steps) : 0
    const risers = slope ? Array.from({ length: steps }, (_, i) => (slope.rise * (steps - i)) / steps) : []
    return (
      <>
        {risers.map((r, i) => <rect key={`s${i}`} className={styles.deck} x={centre - inner / 2} y={yu(B + r)} width={inner} height={r} />)}
        {lights.map((l, i) => <line key={`l${i}`} className={styles.light} x1={centre - l.half} x2={centre + l.half} y1={yu(l.y)} y2={yu(l.y)} />)}
        {Array.from({ length: n }, (_, i) => (
          <g key={`d${i}`}>
            <rect className={styles.drawer} x={u.fromLeftMm + i * fw + DRAWER_GAP} y={yu(B - DRAWER_GAP)} width={fw - 2 * DRAWER_GAP} height={B - 2 * DRAWER_GAP} />
            <line className={styles.handle} x1={u.fromLeftMm + i * fw + (fw - hw) / 2} x2={u.fromLeftMm + i * fw + (fw + hw) / 2} y1={yu(hy)} y2={yu(hy)} />
          </g>
        ))}
      </>
    )
  }
  // Task E.6: Dikko rails across the back; a niche panel's frame filled round its openings, glass in each (as on the PDF).
  const faceLines = (u: SceneUnit, yu: (up: number) => number) => {
    const glass = glassOf(u)
    const centre = u.fromLeftMm + u.widthMm / 2
    const cells = nicheCells(u, glass)
    const box = (x0: number, x1: number, y0: number, y1: number) => `M${x0},${yu(y0)} L${x1},${yu(y0)} L${x1},${yu(y1)} L${x0},${yu(y1)} Z`
    return (
      <>
        {railHeights(u, glass).map((y) => <line key={`r${y}`} className={styles.drawer} x1={u.fromLeftMm + PANEL} x2={u.fromLeftMm + u.widthMm - PANEL} y1={yu(y)} y2={yu(y)} />)}
        {cells.length > 0 && (
          <path className={styles.archCorners} fillRule="evenodd"
            d={[box(u.fromLeftMm, u.fromLeftMm + u.widthMm, u.baseHeightMm, u.heightMm), ...cells.map((c) => box(centre + c.x0, centre + c.x1, c.y0, c.y1))].join(' ')} />
        )}
        {/* Task K.2: the standing panels against the back of a level. */}
        {u.shelfLooks?.flatMap((l) => levelOpenings(u, glass, l.shelf).flatMap((o, i) => panelShapes(o, l.backPanel).map((s, k) => {
          const [r, up, half] = [s.arch ? Math.min(s.widthMm / 2, s.heightMm) : 0, o.y0 - (u.fromFloorMm ?? 0), s.widthMm / 2]
          const x = centre + s.x
          return <path key={`p${l.shelf}.${i}.${k}`} className={styles.archTrim} d={`M${x - half},${yu(up)} V${yu(up + s.heightMm - r)} ${r ? `A${r},${r} 0 0 1 ${x + half},${yu(up + s.heightMm - r)}` : `H${x + half}`} V${yu(up)} Z`} />
        })))}
        {u.glassHeightMm > 0 && cells.map((c, i) => <rect key={`n${i}`} className={styles.glass} x={centre + c.x0} y={yu(c.y1)} width={c.x1 - c.x0} height={c.y1 - c.y0} />)}
      </>
    )
  }
  // Task D.10: an arched top's filled corners and its trim.
  const archLines = (u: SceneUnit, yu: (up: number) => number) => {
    const arch = archOf(u, glassOf(u))
    const centre = u.fromLeftMm + u.widthMm / 2
    // Task D.11: a cut-out shape is the front frame with its hole, and the trim round the hole.
    const hole = holeOf(u, glassOf(u))
    const o = openingOf(u, glassOf(u))
    if (hole.length && o) {
      const frame = outlinePath([{ x: o.x0, y: o.y0 }, { x: o.x1, y: o.y0 }, { x: o.x1, y: o.y1 }, { x: o.x0, y: o.y1 }], centre, yu)
      const ring = outlinePath(hole, centre, yu)
      return (
        <>
          <path className={styles.archCorners} d={`${frame} ${ring}`} fillRule="evenodd" />
          <path className={styles.archTrim} d={ring} />
        </>
      )
    }
    if (u.topShape === 'Hexagon' && isWallType(glassOf(u))) return <path className={styles.archTrim} d={outlinePath(hexInner(u), centre, yu)} />
    if (!arch) return null
    const paths = archPaths(arch, u.fromLeftMm, yu)
    return (
      <>
        <path className={styles.archCorners} d={paths.corners} />
        <path className={styles.archTrim} d={paths.curve} />
      </>
    )
  }
  const levelsOfUnit = (u: SceneUnit) => levelsOf(u, unitTypes.find((t) => t.id === u.unitTypeId)?.glass ?? 'Front')
  const propOf = (id: number) => library.props.find((x) => x.id === id)

  /** A point on the drawing in mm (x along the wall, up from the floor). */
  const toMm = (e: PointerEvent) => {
    const m = svg.current?.getScreenCTM()
    if (!m) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, up: H - p.y }
  }

  const change = (unit: number, next: Placement[], keep: Picked | null) => {
    onPlacements?.(index, unit, next)
    setPiece(keep)
  }

  /** Moves the picked piece to x along the wall, landing on the level at height `up`. */
  const moveTo = (p: Picked, x: number, up: number) => {
    const u = wall.units[p.unit]!
    const levels = levelsOfUnit(u)
    const from = u.placements[p.ref.placement]
    const current = levels.find((l) => from && levelKey(l) === levelKey(from))
    if (!current) return
    const target = levelAt(levels, up, current, x - u.fromLeftMm - u.widthMm / 2)
    const same = levelKey(target) === levelKey(current)
    change(p.unit, movePiece(u.placements, levels, library.props, p.ref, target, x - u.fromLeftMm - u.widthMm / 2), same ? p : null)
  }

  const onKey = (e: KeyboardEvent, p: Picked, at: { x: number; level: Level }) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setPiece(p)
      return
    }
    if (!piece || piece.unit !== p.unit || piece.ref.placement !== p.ref.placement || piece.ref.piece !== p.ref.piece) return
    const u = wall.units[p.unit]!
    const ux = at.x - u.fromLeftMm - u.widthMm / 2
    const shelves = levelsOfUnit(u).filter((l) => l.board === 0 && (!l.onBase || (ux >= l.x0 && ux <= l.x1))).sort((a, b) => a.y - b.y)
    const k = shelves.findIndex((l) => l.y === at.level.y)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') moveTo(p, at.x + (e.key === 'ArrowLeft' ? -KEY_STEP : KEY_STEP), at.level.y)
    else if (e.key === 'ArrowUp' && shelves[k + 1]) moveTo(p, at.x, shelves[k + 1]!.y)
    else if (e.key === 'ArrowDown' && k > 0) moveTo(p, at.x, shelves[k - 1]!.y)
    else if (e.key === 'Escape') setPiece(null)
    else return
    e.preventDefault()
  }

  /** A unit's props, back rows first so the front ones are on top. */
  const pieceRects = (u: SceneUnit, k: number) => {
      const isPicked = (ref: PieceRef) => Number(piece?.unit === k && piece.ref.placement === ref.placement && piece.ref.piece === ref.piece)
      const levels = levelsOfUnit(u)
      const centre = u.fromLeftMm + u.widthMm / 2
      const all = u.placements.flatMap((pl, pi) => {
        const prop = propOf(pl.propId)
        const level = levels.find((l) => levelKey(l) === levelKey(pl))
        if (!prop || !level) return []
        return piecesOf(pl, levels, prop).map((q, qi) => ({ pl, prop, level, q, ref: { placement: pi, piece: qi } }))
      }).sort((a, b) => isPicked(a.ref) - isPicked(b.ref) || a.q.z - b.q.z) // the picked one on top
      return all.map(({ prop, level, q, ref }) => {
        const me: Picked = { unit: k, ref }
        const on = piece?.unit === k && piece.ref.placement === ref.placement && piece.ref.piece === ref.piece
        const [w, h] = [prop.lengthMm ?? 100, prop.heightMm ?? 100]
        const x = on && drag ? drag.x : centre + q.x
        const up = on && drag ? drag.y : level.y + riseAt(level, q.z)
        return (
          <rect
            key={`p${ref.placement}-${ref.piece}`}
            className={on ? styles.pieceOn : styles.piece}
            x={x - w / 2} y={y(up + h)} width={w} height={h}
            tabIndex={editable ? 0 : undefined}
            role={editable ? 'button' : undefined}
            aria-label={editable ? `${propName(prop)} on ${u.code || u.name}, ${level.label}` : undefined}
            aria-pressed={editable ? on : undefined}
            onKeyDown={editable ? (e) => onKey(e, me, { x: centre + q.x, level }) : undefined}
            onPointerDown={editable ? (e) => {
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              setPiece(me)
              setDrag({ x: centre + q.x, y: level.y + riseAt(level, q.z), press: pressAt(e), moved: false })
            } : undefined}
            onPointerMove={editable ? (e) => {
              if (!on || !drag) return
              const p = drag.moved || slidFrom(drag.press, e) ? toMm(e) : null
              if (p) setDrag({ ...drag, x: p.x, y: p.up, moved: true })
            } : undefined}
            onPointerUp={editable ? () => {
              if (on && drag?.moved) moveTo(me, drag.x, drag.y)
              setDrag(null)
            } : undefined}
          />
        )
      })
  }

  const pickedUnit = piece ? wall.units[piece.unit] : undefined
  const pickedPlacement = pickedUnit?.placements[piece!.ref.placement]
  const pickedProp = pickedPlacement ? propOf(pickedPlacement.propId) : undefined

  return (
    <div className={styles.wrap}>
      <Field label="Wall" className={styles.pick}>
        <Select value={index} onChange={(e) => {
          setPicked(Number(e.target.value))
          setPiece(null)
        }}>
          {walls.map((w, i) => <option key={i} value={i}>{w.name || `Wall ${i + 1}`} · {mm(w.lengthMm)}</option>)}
        </Select>
      </Field>
      <svg
        ref={svg}
        className={styles.svg}
        viewBox={`${-pad * 2} ${-pad * 1.5} ${L + pad * 3} ${H + pad * 1.5 + below}`}
        role="img"
        aria-label={`Elevation of wall ${wall.name}: ${mm(L)} long, ${mm(H)} high, ${count(wall.units.length, 'unit')}`}
        style={{ fontSize: fs }}
        onPointerDown={(e) => e.target === e.currentTarget && setPiece(null)}
      >
        <rect className={styles.wall} x={0} y={0} width={L} height={H} onPointerDown={() => setPiece(null)} />
        {wall.openings.map((o, k) => {
          const top = o.heightMm === null ? H : o.fromFloorMm + o.heightMm
          return (
            <g key={`o${k}`}>
              <rect className={styles.opening} x={o.fromLeftMm} y={y(top)} width={o.widthMm} height={top - o.fromFloorMm} />
              <text className={styles.openingText} x={o.fromLeftMm + o.widthMm / 2} y={y((o.fromFloorMm + top) / 2)} textAnchor="middle">
                {o.name || o.type}
              </text>
            </g>
          )
        })}
        {wall.units.map((u, k) => {
          const end = u.fromLeftMm + u.widthMm
          const label = u.code ? `${u.code} ${u.name}` : u.name
          const yu = (up: number) => y(up + (u.fromFloorMm ?? 0)) // task D.11: a hanging unit starts at its From floor
          const centre = u.fromLeftMm + u.widthMm / 2
          const hexagon = u.topShape === 'Hexagon' && isWallType(glassOf(u))
          const shelfHalf = (up: number) => (hexagon ? hexHalfWidthAt(u, up) : u.widthMm / 2)
          return (
            <g key={`u${k}`}>
              {hexagon
                ? <path className={styles.unit} d={outlinePath(hexPoints(u.widthMm / 2, 0, u.heightMm), centre, yu)} onPointerDown={() => setPiece(null)} />
                : <rect className={styles.unit} x={u.fromLeftMm} y={yu(u.heightMm)} width={u.widthMm} height={u.heightMm} onPointerDown={() => setPiece(null)} />}
              {u.baseHeightMm > 0 && !hexagon && <line className={styles.base} x1={u.fromLeftMm} x2={end} y1={yu(u.baseHeightMm)} y2={yu(u.baseHeightMm)} />}
              {u.glassHeightMm > 0 && !hexagon && !nicheCells(u, glassOf(u)).length && (
                <rect className={styles.glass} x={u.fromLeftMm + fs * 0.3} y={yu(u.baseHeightMm + u.glassHeightMm)} width={Math.max(0, u.widthMm - fs * 0.6)} height={u.glassHeightMm} />
              )}
              {mirrorMark(u, yu)}
              {u.shelfHeights.map((h) => (
                <line key={h} className={styles.shelf} x1={centre - shelfHalf(u.baseHeightMm + h)} x2={centre + shelfHalf(u.baseHeightMm + h)} y1={yu(u.baseHeightMm + h)} y2={yu(u.baseHeightMm + h)} />
              ))}
              {fittingLines(u, yu)}
              {faceLines(u, yu)}
              {archLines(u, yu)}
              {baseTiers(u, glassOf(u), u.bases ?? []).map((t, i) => { // task E.8a: bases from the front (level heights include the lift)
                const bases = u.bases ?? []
                const base = t.baseNo - 1 // the base this tier belongs to (0…)
                const moving = baseDrag?.unit === k && (baseDrag.base === base || bases[base]?.onBase === baseDrag.base + 1) // task E.8c: its sub-bases go along
                const dx = moving ? baseDrag!.dx : 0
                const canMove = editable && !!onMoveBase
                return (
                  <rect key={`b${i}`} className={styles.deck} x={centre + t.x + dx - t.widthMm / 2} y={y(t.bottom + t.heightMm)} width={t.widthMm} height={t.heightMm}
                    style={canMove ? { cursor: 'ew-resize', touchAction: 'none' } : undefined}
                    onPointerDown={canMove ? (e) => {
                      e.stopPropagation()
                      e.currentTarget.setPointerCapture(e.pointerId)
                      setPiece(null)
                      const p = toMm(e)
                      if (p) setBaseDrag({ unit: k, base, from: p.x, dx: 0, press: pressAt(e) })
                    } : undefined}
                    onPointerMove={canMove ? (e) => {
                      const p = baseDrag?.unit === k && baseDrag.base === base && (baseDrag.dx !== 0 || slidFrom(baseDrag.press, e)) ? toMm(e) : null
                      if (p) setBaseDrag({ ...baseDrag!, dx: Math.round((p.x - baseDrag!.from) / 10) * 10 })
                    } : undefined}
                    onPointerUp={canMove ? () => {
                      if (baseDrag?.unit === k && baseDrag.base === base && baseDrag.dx !== 0) {
                        const fromLeftMm = Math.max(0, fromLeftOf(u, glassOf(u), bases, base) + baseDrag.dx)
                        const next = bases.map((b, j) => (j === base ? { ...b, fromLeftMm } : b))
                        onMoveBase!(index, k, base, fromLeftMm, propsAfterMove(u, glassOf(u), bases, next, u.placements))
                      }
                      setBaseDrag(null)
                    } : undefined}
                    onPointerCancel={canMove ? () => setBaseDrag(null) : undefined}>
                    {canMove && <title>{`${bases[base]?.onBase ? 'Sub-base' : 'Base'} ${base + 1}: drag to move it`}</title>}
                  </rect>
                )
              })}
              {(u.trays ?? []).flatMap((t, i) => trayPlaces(u, glassOf(u), t).flatMap((p, j) => { // task E.9: trays from the front
                const h = t.standing ? traySize(t).heightMm : t.heightMm // 21 Dec 2026: a standing tray shows its face, as tall as it stands
                return [
                                    <rect key={`t${i}.${j}`} className={styles.deck} x={centre + p.x - t.widthMm / 2} y={y(p.y + h)} width={t.widthMm} height={h} />,
                ]
              }))}
              <text className={styles.label} x={u.fromLeftMm + u.widthMm / 2} y={yu(u.heightMm) - fs * 0.5} textAnchor="middle" textLength={label.length * fs * 0.55 > u.widthMm ? u.widthMm * 0.95 : undefined} lengthAdjust="spacingAndGlyphs">
                {label}
              </text>
              {u.pillarAfterMm > 0 && <rect className={styles.pillar} x={end} y={y(u.heightMm)} width={u.pillarAfterMm} height={u.heightMm} />}
              {pieceRects(u, k)}
            </g>
          )
        })}
        <line className={styles.floor} x1={-pad} x2={L + pad} y1={H} y2={H} />
        {chain.map((s, k) => (
          <g key={`d${k}`}>
            <line className={styles.tick} x1={s.from} x2={s.from} y1={H + fs * 0.4} y2={H + fs * 1.9} />
            <text className={s.kind === 'unit' ? styles.dim : styles.dimSoft} x={(s.from + s.to) / 2} y={H + fs * 1.5} textAnchor="middle"
              style={{ fontSize: Math.min(fs, ((s.to - s.from) / Math.max(1, String(s.to - s.from).length)) * 1.6) }}>
              {Math.round(s.to - s.from)}
            </text>
          </g>
        ))}
        <line className={styles.tick} x1={L} x2={L} y1={H + fs * 0.4} y2={H + fs * 3.6} />
        <line className={styles.tick} x1={0} x2={0} y1={H + fs * 0.4} y2={H + fs * 3.6} />
        <line className={styles.tick} x1={0} x2={L} y1={H + fs * 3.2} y2={H + fs * 3.2} />
        <text className={styles.dim} x={L / 2} y={H + fs * 3} textAnchor="middle">{mm(L)}</text>
        <text className={styles.dim} x={-fs * 0.8} y={H / 2} textAnchor="middle" transform={`rotate(-90 ${-fs * 0.8} ${H / 2})`}>{mm(H)}</text>
      </svg>
      {editable && piece && pickedUnit && pickedPlacement && (
        <div className={styles.pieceBar} role="group" aria-label="Picked prop">
          <span className={styles.pieceName}>
            <strong>{propName(pickedProp)}</strong> · {pickedUnit.code || pickedUnit.name}
          </span>
          <Field label="Swap this one for">
            <Select value={pickedPlacement.propId} onChange={(e) => {
              const levels = levelsOfUnit(pickedUnit)
              change(piece.unit, swapPiece(pickedUnit.placements, levels, library.props, piece.ref, Number(e.target.value)), null)
            }}>
              {library.props.filter((x) => x.isActive || x.id === pickedPlacement.propId).map((x) => <option key={x.id} value={x.id}>{propName(x)}</option>)}
            </Select>
          </Field>
          <Button variant="ghost" size="sm" icon={<Trash2 />} onClick={() =>
            change(piece.unit, removePiece(pickedUnit.placements, levelsOfUnit(pickedUnit), library.props, piece.ref), null)}>
            Remove this one
          </Button>
        </div>
      )}
      {editable && <p className={styles.empty}>Tap a prop to swap or remove it; drag it along its shelf or onto another one, or onto a base (arrow keys once picked). Drag a base to move it.</p>}
    </div>
  )
}
