import { useState } from 'react'
import { Field, Select } from '../../../shared/ui'
import { mm } from '../plan/plan'
import { dimensionChain } from './elevation'
import type { SceneWall } from './look'
import styles from './ElevationView.module.css'

/**
 * Wall elevation (task D.4): pick a wall and see it drawn to scale from the front, with each unit's width and the
 * pillars in mm underneath, base and glass lines, shelves, unit codes and names above, and openings dashed.
 * Decided 27 Nov 2026: one wall at a time, picked from a list.
 */
export function ElevationView({ walls }: { walls: SceneWall[] }) {
  const [picked, setPicked] = useState(0)
  const index = Math.min(picked, Math.max(0, walls.length - 1))
  const wall = walls[index]
  if (!wall || !(wall.lengthMm > 0) || !(wall.heightMm > 0)) {
    return <p className={styles.empty}>Add a wall with its length and height to see its elevation.</p>
  }

  const [L, H] = [wall.lengthMm, wall.heightMm]
  const fs = Math.max(60, Math.max(L, H) / 55) // text size in mm, so labels stay readable on long walls
  const pad = fs * 2
  const below = fs * 4.5
  const y = (up: number) => H - up // SVG y runs down; the drawing's height runs up from the floor
  const chain = dimensionChain(L, wall.units)

  return (
    <div className={styles.wrap}>
      <Field label="Wall" className={styles.pick}>
        <Select value={index} onChange={(e) => setPicked(Number(e.target.value))}>
          {walls.map((w, i) => <option key={i} value={i}>{w.name || `Wall ${i + 1}`} · {mm(w.lengthMm)}</option>)}
        </Select>
      </Field>
      <svg
        className={styles.svg}
        viewBox={`${-pad * 2} ${-pad * 1.5} ${L + pad * 3} ${H + pad * 1.5 + below}`}
        role="img"
        aria-label={`Elevation of wall ${wall.name}: ${mm(L)} long, ${mm(H)} high, ${wall.units.length} units`}
        style={{ fontSize: fs }}
      >
        <rect className={styles.wall} x={0} y={0} width={L} height={H} />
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
          return (
            <g key={`u${k}`}>
              <rect className={styles.unit} x={u.fromLeftMm} y={y(u.heightMm)} width={u.widthMm} height={u.heightMm} />
              {u.baseHeightMm > 0 && <line className={styles.base} x1={u.fromLeftMm} x2={end} y1={y(u.baseHeightMm)} y2={y(u.baseHeightMm)} />}
              {u.glassHeightMm > 0 && (
                <rect className={styles.glass} x={u.fromLeftMm + fs * 0.3} y={y(u.baseHeightMm + u.glassHeightMm)} width={Math.max(0, u.widthMm - fs * 0.6)} height={u.glassHeightMm} />
              )}
              {u.shelfHeights.map((h) => (
                <line key={h} className={styles.shelf} x1={u.fromLeftMm} x2={end} y1={y(u.baseHeightMm + h)} y2={y(u.baseHeightMm + h)} />
              ))}
              <text className={styles.label} x={u.fromLeftMm + u.widthMm / 2} y={y(u.heightMm) - fs * 0.5} textAnchor="middle" textLength={label.length * fs * 0.55 > u.widthMm ? u.widthMm * 0.95 : undefined} lengthAdjust="spacingAndGlyphs">
                {label}
              </text>
              {u.pillarAfterMm > 0 && <rect className={styles.pillar} x={end} y={y(u.heightMm)} width={u.pillarAfterMm} height={u.heightMm} />}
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
    </div>
  )
}
