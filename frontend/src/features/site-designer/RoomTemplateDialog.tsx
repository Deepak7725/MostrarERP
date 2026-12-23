import { useState } from 'react'
import { Button, ChoiceChips, Dialog, Field } from '../../shared/ui'
import { LengthInput } from '../../shared/length/LengthField'
import { formatSize, useLengthUnit } from '../../shared/length/lengthUnit'
import { FloorPlan } from './plan/FloorPlan'
import { mm, tracePlan } from './plan/plan'
import { DEFAULT_ENTRANCE_MM, DEFAULT_ROOM_HEIGHT_MM, hasEntrance, MIN_ROOM_MM, READY_SIZES, ROOM_LABELS, ROOM_TEMPLATES, roomWalls, type RoomTemplate, type RoomWall } from './plan/rooms'
import { WithShopPreview } from './scene/UnitPreviewBox'
import type { Library, SceneShop } from './scene/look'
import type { UnitTypeOption } from './siteDesignsApi'
import styles from './SiteDesigns.module.css'
import { count } from '../../shared/lib/count'

/**
 * Task E.4: Start from a template. Pick a shape, type the width and depth (or tap a ready size) and the walls appear;
 * walls already drawn are replaced at once, with Undo in the message after (same as Fill wall).
 */
export function RoomTemplateDialog({ existing, heightMm: startHeight, preview, library, unitTypes, onClose, onUse }: {
  existing: number
  heightMm: number | null
  /** Task F.7: the shop with these walls, for the live 3D picture (nothing changes until Draw walls). */
  preview: (walls: RoomWall[], heightMm: number) => SceneShop
  library: Library
  unitTypes: UnitTypeOption[]
  onClose: () => void
  onUse: (walls: RoomWall[], heightMm: number) => void
}) {
  const lengthUnit = useLengthUnit()
  const [template, setTemplate] = useState<RoomTemplate>('ShopFront')
  const [width, setWidth] = useState<number | null>(5000)
  const [depth, setDepth] = useState<number | null>(4000)
  const [height, setHeight] = useState<number | null>(startHeight ?? DEFAULT_ROOM_HEIGHT_MM)
  const [entrance, setEntrance] = useState<number | null>(DEFAULT_ENTRANCE_MM)
  const [view, setView] = useState<'3d' | '2d'>('3d')
  const withEntrance = hasEntrance(template)
  const tooSmall = (v: number | null) => (v && v < MIN_ROOM_MM ? `At least ${mm(MIN_ROOM_MM)}.` : undefined)
  const sizeOk = !!width && !!depth && !tooSmall(width) && !tooSmall(depth)
  const walls = sizeOk && width && depth ? roomWalls(template, width, depth, entrance ?? DEFAULT_ENTRANCE_MM) : []
  const ready = walls.length > 0 && !!height && height >= 1 && height <= 20_000 && (!withEntrance || (!!entrance && entrance >= 1))

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Start from a template"
      description="Pick the shape and type the size. The walls appear in order round the room; change any of them after."
      onSubmit={() => ready && onUse(walls, height!)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!ready}>Draw walls</Button>
        </>
      }
    >
      <div className={styles.templateLayout}>
      {/* The room being picked, drawn like the editor's plan, so the salesperson sees it before the walls are drawn (owner, 17 Dec 2026). */}
      {/* Task F.7: 3D first, the flat plan one tap away. */}
      <div className={styles.templatePreview}>
        <ChoiceChips aria-label="Picture" options={[{ value: '3d', label: '3D' }, { value: '2d', label: '2D plan' }]} value={view} onChange={setView} />
        {view === '3d'
          ? <WithShopPreview shop={preview(walls, height || DEFAULT_ROOM_HEIGHT_MM)} library={library} unitTypes={unitTypes} />
          : <FloorPlan preview walls={walls.map((w) => ({
              name: w.name, lengthMm: w.lengthMm, cornerDegrees: w.cornerDegrees,
              openings: w.entrance ? [{ type: 'Entrance', name: 'Entrance', ...w.entrance }] : [],
            }))} />}
      </div>
      <div className={styles.templateChoices}>
      <Field label="Shape">
        <ChoiceChips aria-label="Shape" options={ROOM_TEMPLATES.map((t) => ({ value: t, label: ROOM_LABELS[t], icon: <ShapeIcon template={t} /> }))} value={template}
          onChange={(t) => {
            setTemplate(t)
            // A corridor is long and narrow: moving to or from it starts at its first ready size; otherwise the typed size stays.
            if (t === 'Corridor' || template === 'Corridor') {
              const [w, d] = READY_SIZES[t][0]!
              setWidth(w)
              setDepth(d)
            }
          }} />
      </Field>
      <div className={styles.readySizes} role="group" aria-label="Ready sizes">
        {READY_SIZES[template].map(([w, d]) => (
          <Button key={`${w}x${d}`} size="sm" variant={w === width && d === depth ? 'primary' : 'secondary'} onClick={() => { setWidth(w); setDepth(d) }}>
            {formatSize([w, d], lengthUnit)}
          </Button>
        ))}
      </div>
      <div className={styles.formGrid}>
        <Field label={`Width (${lengthUnit})`} hint={template === 'Corridor' ? 'The long side' : 'Along the back wall'} error={tooSmall(width)}>
          <LengthInput unit={lengthUnit} valueMm={width} onChangeMm={setWidth} />
        </Field>
        <Field label={`Depth (${lengthUnit})`} hint={template === 'Corridor' ? 'Front to back is the short side' : 'Front to back'} error={tooSmall(depth)}>
          <LengthInput unit={lengthUnit} valueMm={depth} onChangeMm={setDepth} />
        </Field>
        <Field label={`Wall height (${lengthUnit})`}>
          <LengthInput unit={lengthUnit} valueMm={height} onChangeMm={setHeight} />
        </Field>
        {withEntrance && (
          <Field label={`Entrance width (${lengthUnit})`} hint="In the middle of the front">
            <LengthInput unit={lengthUnit} valueMm={entrance} onChangeMm={setEntrance} />
          </Field>
        )}
      </div>
      </div>
      </div>
      <p className={styles.fillResult} role="status">
        {walls.length > 0
          ? `${count(walls.length, 'wall')}${withEntrance ? ' · entrance on the Front' : ''}${existing > 0 ? ` · replaces the ${count(existing, 'wall')} now drawn, with their units (Undo in the message after)` : ''}`
          : width && depth ? `A room must be at least ${mm(MIN_ROOM_MM)} on each side.` : 'Type the width and depth.'}
      </p>
    </Dialog>
  )
}

/** A small outline of each shape on its chip, from the same walls a template draws. */
function ShapeIcon({ template }: { template: RoomTemplate }) {
  const [w, d] = READY_SIZES[template][0]!
  const { points, bounds } = tracePlan(roomWalls(template, w, d))
  return (
    <svg viewBox={`${bounds.minX} ${bounds.minY} ${bounds.maxX - bounds.minX} ${bounds.maxY - bounds.minY}`} width="20" height="16" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <polygon points={points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
