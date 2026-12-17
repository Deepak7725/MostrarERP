import { useRef, useState, type PointerEvent } from 'react'
import { Notice } from '../../../shared/ui'
import { along, floorPattern, mm, outward, tracePlan, type Point } from './plan'
import { snap } from './units'
import styles from './FloorPlan.module.css'

export interface FloorPlanWall {
  name: string
  lengthMm: number
  cornerDegrees: number
  openings: { type: string; name: string | null; fromLeftMm: number; widthMm: number }[]
}

/** A unit drawn on the plan (task D.3). `freeIndex` makes it draggable (free-standing units). */
export interface FloorPlanUnit {
  key: string
  corners: Point[]
  colour: string
  label: string
  title: string
  warn: boolean
  freeIndex?: number
  /** Task D.17: where the label goes when the middle of the corners is outside the shape (an L). */
  labelAt?: Point
  /** Task D.17: a free-standing unit's own centre (an L's corners do not average to it), for dragging. */
  at?: Point
  /** Task D.22: a wall unit's wall and place in its row, for tap-to-edit. */
  wallIndex?: number
  unitIndex?: number
}

/**
 * The 2D floor plan, drawn to scale from the walls (task D.2, design §5.9: thin ink lines, gold wall names, mm in mono).
 * Openings are gold marks on their wall; a room that does not close shows the gap as a dashed red line and a warning.
 * Units (task D.3) are filled in their unit type's colour with their code; units with a warning get a red outline.
 * With `onMoveFree`, free-standing units can be dragged (10 mm steps; x, y and angle can also be typed).
 */
export function FloorPlan({ walls, units = [], floor = {}, active = null, onMoveFree, onOpenUnit, preview = false }: {
  walls: FloorPlanWall[]
  units?: FloorPlanUnit[]
  /** Task D.19: the floor's border and centre inlay, drawn as thin outlines under the units. */
  floor?: { floorBorderMm?: number; floorInlayMm?: number }
  /** Task D.22: the wall being worked on, drawn thicker in gold. */
  active?: number | null
  onMoveFree?: (index: number, xMm: number, yMm: number) => void
  /** Task D.22: a tap on a unit (not a drag) opens its box. */
  onOpenUnit?: (unit: FloorPlanUnit) => void
  /** Task E.4: a small picture (Start from a template): bigger labels so they read at that size, no "room closes" line. */
  preview?: boolean
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ index: number; dx: number; dy: number } | null>(null)
  const pressed = useRef<{ x: number; y: number; dragged: boolean } | null>(null)
  const plan = tracePlan(walls)
  if (walls.length === 0) return <p className={styles.empty}>Add the walls to see the plan.</p>

  const { minX, minY, maxX, maxY } = plan.bounds
  const span = Math.max(maxX - minX, maxY - minY, 1000)
  const font = span / (preview ? 18 : 32)
  const pad = font * 6
  const viewBox = [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2].join(' ')
  const first = plan.points[0]!
  const last = plan.points[plan.points.length - 1]!
  const bar = scaleBar(span)
  const pattern = floorPattern(plan.points, walls.length, floor)
  const labels = walls.map((wall, i) => {
    const a = plan.points[i]!
    const b = plan.points[i + 1]!
    const out = outward(a, b)
    const mid = along(a, b, wall.lengthMm / 2)
    // Names sit outside the room: centred above or below a wall that runs across, beside one that runs up or down.
    const side = Math.abs(out.x) > 0.7
    const gap = side ? font * 0.8 : font * 2.2
    const label = { x: mid.x + out.x * gap, y: mid.y + out.y * gap }
    const textAnchor = side ? (out.x < 0 ? 'end' : 'start') : 'middle'
    // Rough box of the two lines, for the overlap check below.
    const w = Math.max((wall.name || `Wall ${i + 1}`).length, mm(wall.lengthMm || 0).length) * font * 0.6
    const left = textAnchor === 'end' ? label.x - w : textAnchor === 'middle' ? label.x - w / 2 : label.x
    return { label, anchor: { textAnchor } as const, box: { x1: left, x2: left + w, y1: label.y - font * 1.6, y2: label.y + font * 1.1 } }
  })
  // Task E.4: in the small template picture a label that would cover another is left out (longer walls first);
  // the editor's plan keeps every label.
  const shown = new Set<number>()
  for (const i of walls.map((_, k) => k).sort((x, y) => (walls[y]!.lengthMm || 0) - (walls[x]!.lengthMm || 0))) {
    const m = labels[i]!.box
    if (!preview || ![...shown].some((k) => { const o = labels[k]!.box; return m.x1 < o.x2 && o.x1 < m.x2 && m.y1 < o.y2 && o.y1 < m.y2 })) shown.add(i)
  }
  const toPlan = (e: PointerEvent) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
  const centre = (c: Point[]) => ({ x: c.reduce((s, p) => s + p.x, 0) / c.length, y: c.reduce((s, p) => s + p.y, 0) / c.length })

  return (
    <div className={styles.wrap}>
      <svg
        ref={svg}
        className={styles.plan}
        onPointerMove={(e) => {
          if (pressed.current && Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) > DRAG_SLOP_PX) pressed.current.dragged = true
          if (!drag || !onMoveFree) return
          const p = toPlan(e)
          onMoveFree(drag.index, snap(p.x - drag.dx), snap(p.y - drag.dy))
        }}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
        viewBox={viewBox}
        role="img"
        aria-label={`Floor plan with ${walls.length} walls. ${plan.closes ? 'The room closes.' : `Gap of ${mm(plan.gapMm)}.`}`}
      >
        {pattern.border && <polygon className={styles.floorLine} points={pattern.border.map((p) => `${p.x},${p.y}`).join(' ')} strokeWidth={font * 0.08}><title>Floor border</title></polygon>}
        {pattern.inlay && <circle className={styles.floorLine} cx={pattern.inlay.x} cy={pattern.inlay.y} r={pattern.inlay.r} strokeWidth={font * 0.08}><title>Floor inlay</title></circle>}
        {walls.map((wall, i) => {
          const a = plan.points[i]!
          const b = plan.points[i + 1]!
          const { label, anchor } = labels[i]!
          return (
            <g key={i}>
              {i === active && <line className={styles.wallActive} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />}
              <line className={styles.wall} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
              {wall.openings.map((o, j) => {
                const s = along(a, b, o.fromLeftMm)
                const e = along(a, b, o.fromLeftMm + o.widthMm)
                return (
                  <line key={j} className={styles.opening} x1={s.x} y1={s.y} x2={e.x} y2={e.y}>
                    <title>{`${o.name ?? o.type}: ${mm(o.widthMm)}`}</title>
                  </line>
                )
              })}
              {shown.has(i) && <>
              <text className={`${styles.name} ${i === active ? styles.nameActive : ''}`} style={anchor} x={label.x} y={label.y - font * 0.6} fontSize={font}>{wall.name || `Wall ${i + 1}`}</text>
              <text className={styles.size} style={anchor} x={label.x} y={label.y + font * 0.7} fontSize={font * 0.85}>{mm(wall.lengthMm || 0)}</text>
              </>}
            </g>
          )
        })}
        {units.map((u) => {
          const c = u.labelAt ?? centre(u.corners)
          const movable = onMoveFree && u.freeIndex !== undefined
          return (
            <g key={u.key}>
              <polygon
                className={`${styles.unit} ${u.warn ? styles.unitWarn : ''} ${movable ? styles.movable : onOpenUnit ? styles.tappable : ''}`}
                points={u.corners.map((p) => `${p.x},${p.y}`).join(' ')}
                style={{ fill: u.colour }}
                onPointerDown={(e) => {
                  pressed.current = { x: e.clientX, y: e.clientY, dragged: false }
                  if (!movable) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  const p = toPlan(e)
                  setDrag({ index: u.freeIndex!, dx: p.x - (u.at ?? c).x, dy: p.y - (u.at ?? c).y })
                }}
                onClick={() => {
                  if (onOpenUnit && !pressed.current?.dragged) onOpenUnit(u)
                }}
              >
                <title>{u.title}</title>
              </polygon>
              <text className={styles.unitLabel} x={c.x} y={c.y} fontSize={font * 0.7}>{u.label}</text>
            </g>
          )
        })}
        {!plan.closes && plan.gapMm > 0 && <line className={styles.gap} x1={last.x} y1={last.y} x2={first.x} y2={first.y} />}
        <circle className={styles.start} cx={first.x} cy={first.y} r={font * 0.35}>
          <title>Start of the first wall</title>
        </circle>
        <g transform={`translate(${minX - pad + font}, ${maxY + pad - font})`}>
          <line className={styles.wall} x1={0} y1={0} x2={bar.mm} y2={0} />
          <line className={styles.wall} x1={0} y1={-font * 0.4} x2={0} y2={font * 0.4} />
          <line className={styles.wall} x1={bar.mm} y1={-font * 0.4} x2={bar.mm} y2={font * 0.4} />
          <text className={styles.size} x={bar.mm / 2} y={-font * 0.7} fontSize={font * 0.8}>{bar.label}</text>
        </g>
      </svg>
      {walls.length >= 3 && !preview &&
        (plan.closes ? (
          <p className={styles.ok}>The room closes{plan.gapMm > 0 ? ` (within ${mm(plan.gapMm)})` : ''}.</p>
        ) : (
          <Notice tone="warn">
            The room does not close: the last wall ends {mm(plan.gapMm)} from the start of the first wall. Check the lengths and corner angles.
          </Notice>
        ))}
    </div>
  )
}

/** A press that moves more than this is a drag, not a tap (task D.22). */
const DRAG_SLOP_PX = 6

/** A round scale-bar length (1 m, 2 m, 5 m…) about a fifth of the drawing. */
function scaleBar(span: number): { mm: number; label: string } {
  const steps = [500, 1000, 2000, 5000, 10000, 20000]
  const size = steps.find((s) => s >= span / 6) ?? 20000
  return { mm: size, label: size < 1000 ? `${size} mm` : `${size / 1000} m` }
}

