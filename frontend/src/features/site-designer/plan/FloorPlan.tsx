import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { CopyPlus, Pencil, Trash2 } from 'lucide-react'
import { Button, Notice } from '../../../shared/ui'
import { along, floorPattern, mm, outward, tracePlan, type Point } from './plan'
import { snap, turn, TURN_STEP } from './units'
import { pictureCorners, pictureTransform, type PlanPicture } from './trace'
import { pressAt, slidFrom, useTouchDrag, type Press } from './touchDrag'
import styles from './FloorPlan.module.css'
import { count } from '../../../shared/lib/count'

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
  /** Task E.5: a wall unit's From left, for dragging along its wall. */
  fromLeftMm?: number
  /** Task E.5: a free-standing unit's angle, for the turn handle. */
  rotation?: number
  /** Task E.5: the sizes shown while the unit is dragged. */
  readout?: () => string
}

/**
 * The 2D floor plan, drawn to scale from the walls (task D.2, design §5.9: thin ink lines, gold wall names, mm in mono).
 * Openings are gold marks on their wall; a room that does not close shows the gap as a dashed red line and a warning.
 * Units (task D.3) are filled in their unit type's colour with their code; units with a warning get a red outline.
 * With `onMoveFree`, free-standing units can be dragged (10 mm steps; x, y and angle can also be typed); task E.5 adds
 * dragging wall units along their wall (`onMoveWall`), a turn handle on the last touched free unit (`onTurnFree`, 15° steps),
 * a sizes readout while dragging and `onDragEnd` (for Undo). Task F.4: a tap on a unit shows Edit and Duplicate beside it.
 */
export function FloorPlan({ walls, units = [], floor = {}, active = null, onMoveFree, onMoveWall, onTurnFree, onDragStart, onDragEnd, onOpenUnit, onDuplicate, onRemove, preview = false, picture, picks, onPick, toolbar, emptyAction }: {
  walls: FloorPlanWall[]
  units?: FloorPlanUnit[]
  /** Task D.19: the floor's border and centre inlay, drawn as thin outlines under the units. */
  floor?: { floorBorderMm?: number; floorInlayMm?: number }
  /** Task D.22: the wall being worked on, drawn thicker in gold. */
  active?: number | null
  onMoveFree?: (index: number, xMm: number, yMm: number) => void
  /** Task E.5: a wall unit dragged to `wantedMm` From left; `magnetMm` = a fingertip in mm at this zoom. */
  onMoveWall?: (wall: number, unit: number, wantedMm: number, magnetMm: number) => void
  onTurnFree?: (index: number, degrees: number) => unknown
  onDragStart?: (unit: FloorPlanUnit) => void
  onDragEnd?: (unit: FloorPlanUnit) => void
  /** Task D.22: opens a unit's box (task F.4: from the Edit button beside a tapped unit). */
  onOpenUnit?: (unit: FloorPlanUnit) => void
  /** Task F.4: copies a unit beside it; returns the copy's key (it becomes the tapped unit), or null when there was no room. */
  onDuplicate?: (unit: FloorPlanUnit) => string | null
  /** Task F.30: takes the unit away (the message offers Undo). */
  onRemove?: (unit: FloorPlanUnit) => void
  /** Task E.4: a small picture (Start from a template): bigger labels so they read at that size, no "room closes" line. */
  preview?: boolean
  /** Task E.10: the plan picture, faint under everything (only when its Show switch is on). */
  picture?: { url: string; widthPx: number; heightPx: number; place: PlanPicture } | null
  /** Task E.10: points marked so far (plan mm), joined by a gold line. */
  picks?: Point[]
  /** Task E.10: while marking, a tap reports its plan point (units cannot be moved); `magnetMm` = a fingertip in mm at this zoom. */
  onPick?: (p: Point, magnetMm: number) => void
  /** Task E.10: shown in place of the drag hint (the marking steps and their buttons). */
  toolbar?: ReactNode
  /** The editor: a button under "Add the walls to see the plan." */
  emptyAction?: ReactNode
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ key: string; turn?: boolean; dx: number; dy: number } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const pressed = useRef<Press & { id: number; dragged: boolean } | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const shownPicture = picture?.place.shown ? picture : null
  const drawn = walls.length > 0 || !!shownPicture
  useTouchDrag(svg, drawn)
  // Task F.4: Edit and Duplicate sit beside the tapped unit, in screen pixels: measured after drawing and again when the plan
  // changes size (tablet turned).
  const tapped = !drag && !onPick && (onOpenUnit || onDuplicate) ? units.find((u) => u.key === selected) : undefined
  const tappedAt = tapped?.corners.map((p) => `${p.x},${p.y}`).join(' ') ?? ''
  // A counter's turn handle sits on the side its angle points to; when that is up, the bar goes below so it never covers it.
  const handleUp = !!tapped?.at && !!onTurnFree && Math.cos(((tapped.rotation ?? 0) * Math.PI) / 180) > 0.3
  const [barAt, setBarAt] = useState<{ left: number; top: number; below: boolean } | null>(null)
  const actionBar = useRef<HTMLDivElement>(null)
  const barShown = !!barAt
  useLayoutEffect(() => {
    const measure = () => {
      const m = svg.current?.getScreenCTM()
      const box = wrap.current?.getBoundingClientRect()
      if (!tappedAt || !m || !box) return setBarAt(null)
      const pts = tappedAt.split(' ').map((xy) => { const [x, y] = xy.split(',').map(Number); return new DOMPoint(x, y).matrixTransform(m) })
      const top = Math.min(...pts.map((p) => p.y)) - box.top
      const below = handleUp || top < BAR_PX + 8
      const x = pts.reduce((s, p) => s + p.x, 0) / pts.length - box.left
      const half = (actionBar.current?.offsetWidth ?? 2 * BAR_HALF_PX) / 2 // its real width once drawn, so it never sticks out of the plan
      setBarAt({ left: Math.min(Math.max(x, half), box.width - half), top: below ? Math.max(...pts.map((p) => p.y)) - box.top + 8 : top - 8, below })
    }
    measure()
    if (!tappedAt || !svg.current || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(svg.current)
    if (wrap.current) watch.observe(wrap.current)
    return () => watch.disconnect()
  }, [tappedAt, handleUp, barShown])
  const plan = tracePlan(walls)

  if (walls.length === 0 && !shownPicture) return <>{toolbar}<p className={styles.empty}>Add the walls to see the plan.{emptyAction}</p></>

  // Task E.10: the drawing fits the walls and the picture together, so every corner of the picture can be tapped.
  const around = shownPicture ? pictureCorners(shownPicture.place, shownPicture.widthPx, shownPicture.heightPx) : []
  const minX = Math.min(plan.bounds.minX, ...around.map((p) => p.x))
  const minY = Math.min(plan.bounds.minY, ...around.map((p) => p.y))
  const maxX = Math.max(plan.bounds.maxX, ...around.map((p) => p.x))
  const maxY = Math.max(plan.bounds.maxY, ...around.map((p) => p.y))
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
  const toPlan = (e: { clientX: number; clientY: number }) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
  const scale = () => { const m = svg.current!.getScreenCTM()!; return Math.hypot(m.a, m.b) || 1 }
  /** Task E.5: mm from wall `i`'s left end to the point, measured along the wall. */
  const alongWall = (i: number, p: Point) => {
    const [a, b] = [plan.points[i]!, plan.points[i + 1]!]
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length
  }
  const startDrag = (e: PointerEvent<SVGElement>, u: FloorPlanUnit, turning = false) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = toPlan(e)
    const c = u.at ?? centre(u.corners)
    setDrag({ key: u.key, turn: turning, dx: u.wallIndex !== undefined && !u.at ? alongWall(u.wallIndex, p) - (u.fromLeftMm ?? 0) : p.x - c.x, dy: p.y - c.y })
    onDragStart?.(u)
  }
  const endDrag = (e: PointerEvent<SVGSVGElement>) => {
    if (drag && e.pointerId !== pressed.current?.id) return // another finger lifted
    const u = drag && units.find((x) => x.key === drag.key)
    setDrag(null)
    if (u && pressed.current?.dragged) onDragEnd?.(u)
  }
  const dragged = drag ? units.find((x) => x.key === drag.key) : undefined
  const handleFor = units.find((u) => u.key === selected && u.freeIndex !== undefined && onTurnFree)
  const centre = (c: Point[]) => ({ x: c.reduce((s, p) => s + p.x, 0) / c.length, y: c.reduce((s, p) => s + p.y, 0) / c.length })

  return (
    <div ref={wrap} className={styles.wrap}>
      <svg
        ref={svg}
        className={`${styles.plan} ${onPick ? styles.picking : ''}`}
        onClick={onPick ? (e) => { const p = toPlan(e); onPick({ x: p.x, y: p.y }, MAGNET_PX * 2 / scale()) } : undefined}
        onPointerMove={(e) => {
          const press = pressed.current
          if (!press || press.id !== e.pointerId) return // task F.33: only the finger that took hold drags
          press.dragged ||= slidFrom(press, e)
          const u = press.dragged && drag && units.find((x) => x.key === drag.key)
          if (!u) return // a tap is never quite still: it must not move the unit
          const p = toPlan(e)
          if (drag!.turn) {
            const c = u.at!
            onTurnFree?.(u.freeIndex!, turn(Math.round(Math.atan2(p.x - c.x, c.y - p.y) * 180 / Math.PI / TURN_STEP) * TURN_STEP, 0))
          } else if (u.freeIndex !== undefined) onMoveFree?.(u.freeIndex, snap(p.x - drag!.dx), snap(p.y - drag!.dy))
          else onMoveWall?.(u.wallIndex!, u.unitIndex!, alongWall(u.wallIndex!, p) - drag!.dx, MAGNET_PX / scale())
        }}
        onPointerDown={(e) => { if (!drag && !(e.target as Element).closest('[data-unit]')) setSelected(null) }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        viewBox={viewBox}
        role="img"
        aria-label={`Floor plan with ${count(walls.length, 'wall')}. ${plan.closes ? 'The room closes.' : `Gap of ${mm(plan.gapMm)}.`}`}
      >
        {shownPicture && (
          <image className={styles.picture} href={shownPicture.url} width={shownPicture.widthPx} height={shownPicture.heightPx}
            transform={pictureTransform(shownPicture.place)} preserveAspectRatio="none" />
        )}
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
          const movable = u.freeIndex !== undefined ? !!onMoveFree : u.wallIndex !== undefined && !!onMoveWall
          return (
            <g key={u.key}>
              <polygon
                data-unit
                className={`${styles.unit} ${u.warn ? styles.unitWarn : ''} ${movable ? styles.movable : onOpenUnit || onDuplicate ? styles.tappable : ''}`}
                points={u.corners.map((p) => `${p.x},${p.y}`).join(' ')}
                style={{ fill: u.colour }}
                onPointerDown={(e) => {
                  if (drag) return // a second finger while one drags
                  pressed.current = { ...pressAt(e), id: e.pointerId, dragged: false }
                  setSelected(u.key)
                  if (movable) startDrag(e, u)
                }}
              >
                <title>{u.title}</title>
              </polygon>
              <text className={styles.unitLabel} x={c.x} y={c.y} fontSize={font * 0.7}>{u.label}</text>
            </g>
          )
        })}
        {handleFor && (() => {
          // Task E.5: the turn handle sits just past the unit's farthest corner, in the direction its angle points.
          const c = handleFor.at!
          const r = ((handleFor.rotation ?? 0) * Math.PI) / 180
          const reach = Math.max(...handleFor.corners.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) + font * 1.4
          const h = { x: c.x + Math.sin(r) * reach, y: c.y - Math.cos(r) * reach }
          return (
            <g className={styles.turn}>
              <line x1={c.x} y1={c.y} x2={h.x} y2={h.y} />
              <circle cx={h.x} cy={h.y} r={font * 0.55} />
              <circle
                data-unit
                className={styles.turnHit}
                cx={h.x} cy={h.y} r={font * 1.3}
                role="slider" aria-label={`Turn ${handleFor.label || 'unit'}`} aria-valuenow={handleFor.rotation ?? 0} aria-valuemin={0} aria-valuemax={359}
                onPointerDown={(e) => { if (drag) return; pressed.current = { ...pressAt(e), id: e.pointerId, dragged: false }; startDrag(e, handleFor, true) }}
              >
                <title>Drag to turn (15° steps)</title>
              </circle>
            </g>
          )
        })()}
        {picks && picks.length > 0 && (
          <g aria-hidden>
            <polyline className={styles.pickLine} points={picks.map((p) => `${p.x},${p.y}`).join(' ')} />
            {picks.map((p, k) => <circle key={k} className={styles.pick} cx={p.x} cy={p.y} r={font * (k === 0 ? 0.5 : 0.35)} />)}
          </g>
        )}
        {walls.length > 0 && !plan.closes && plan.gapMm > 0 && <line className={styles.gap} x1={last.x} y1={last.y} x2={first.x} y2={first.y} />}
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
      {tapped && barAt && (
        <div ref={actionBar} className={`${styles.unitBar} ${barAt.below ? styles.unitBarBelow : ''}`} style={{ left: barAt.left, top: barAt.top }} role="toolbar" aria-label={`${tapped.label || 'Unit'} actions`}>
          {onOpenUnit && <Button variant="secondary" icon={<Pencil />} onClick={() => onOpenUnit(tapped)}>Edit</Button>}
          {onDuplicate && <Button icon={<CopyPlus />} onClick={() => { const key = onDuplicate(tapped); if (key) setSelected(key) }}>Duplicate</Button>}
          {onRemove && <Button icon={<Trash2 />} iconOnly aria-label={`Remove ${tapped.label || 'unit'}`} title="Remove" onClick={() => { setSelected(null); onRemove(tapped) }} />}
        </div>
      )}
      {toolbar}
      {!toolbar && (onMoveWall || onMoveFree) && !preview && (
        <p className={styles.readout} aria-live="polite">{dragged?.readout?.() ?? 'Drag a unit to move it; tap it to edit, duplicate or remove it. A counter turns with its round handle.'}</p>
      )}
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

/** Task F.4: the Edit / Duplicate bar's height and half its width, to keep it inside the plan. */
const BAR_PX = 48
const BAR_HALF_PX = 110


/** Task E.5: a dragged wall unit is pulled to a wall end, an opening or the next unit within about a fingertip. */
const MAGNET_PX = 12

/** A round scale-bar length (1 m, 2 m, 5 m…) about a fifth of the drawing. */
function scaleBar(span: number): { mm: number; label: string } {
  const steps = [500, 1000, 2000, 5000, 10000, 20000]
  const size = steps.find((s) => s >= span / 6) ?? 20000
  return { mm: size, label: size < 1000 ? `${size} mm` : `${size / 1000} m` }
}

