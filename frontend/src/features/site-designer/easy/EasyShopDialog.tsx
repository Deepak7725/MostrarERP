import { useDeferredValue, useMemo, useState } from 'react'
import { Check, Minus, Plus } from 'lucide-react'
import { Button, Dialog, Field, Notice, PictureTiles, SwatchPicker, type PictureTile } from '../../../shared/ui'
import { count } from '../../../shared/lib/count'
import { LengthInput } from '../../../shared/length/LengthField'
import { formatSize, mmToFeet, useLengthUnit } from '../../../shared/length/lengthUnit'
import type { Surface } from '../../design-library/designLibraryApi'
import { MIN_ROOM_MM, READY_SIZES, ROOM_LABELS, type RoomTemplate, type RoomWall } from '../plan/rooms'
import { isCounter, wallTypes } from '../plan/units'
import { WithShopPreview } from '../scene/UnitPreviewBox'
import { coloursFor, fromValues, makeLook, type Library, type ScenePart } from '../scene/look'
import type { SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { DOORS, easyRoom, easyShop, MAX_COUNTERS, startCounterType, startWallType, type Door, type EasyChoice, type EasyProps, type EasyRoom } from './easyShop'
import { CountersPicture, PropsPicture, RoomPicture, ThemePicture, UnitPicture } from './pictures'
import styles from './EasyShopDialog.module.css'

/** The shapes offered: a shop has a street door, so not the closed rectangle. */
const SHAPES: RoomTemplate[] = ['ShopFront', 'Corridor', 'LShape', 'UShape']
/** One tap on − or + of a size. */
const SIZE_STEP_MM = 500
const MAX_ROOM_MM = 30_000
const PROPS: { value: EasyProps; label: string }[] = [{ value: 'Mixed', label: 'Mixed' }, { value: 'Same', label: 'One kind' }, { value: 'None', label: 'Empty' }]
const SURFACES = [
  { name: 'floorColourId', label: 'Floor', surface: 'Floor', part: 'floor' },
  { name: 'wallColourId', label: 'Walls', surface: 'Wall', part: 'wall' },
] as const satisfies { name: keyof SiteDesignValues; label: string; surface: Surface; part: ScenePart }[]

/**
 * Task F.53 "Make my shop": opens on a finished shop in live 3D; each tap on a picture changes it, the tick takes it. No typing is
 * needed and nothing is refused (easyShop.ts leaves out what does not fit). The design changes only on the tick, with Undo.
 */
export function EasyShopDialog({ values, drawWalls, unitTypes, library, propTypes, onClose, onUse }: {
  /** The design as it is now. */
  values: SiteDesignValues
  drawWalls: (room: RoomWall[]) => SiteDesignValues['walls']
  unitTypes: UnitTypeOption[]
  library: Library
  propTypes: { id: number; name: string }[]
  onClose: () => void
  onUse: (values: SiteDesignValues) => void
}) {
  const lengthUnit = useLengthUnit()
  const active = unitTypes.filter((t) => t.isActive)
  const forWalls = wallTypes(active)
  const counters = active.filter(isCounter)
  const mine = values.walls.length > 0 && values.walls.every((w) => Number(w.lengthMm) > 0)
  const units = values.walls.reduce((n, w) => n + w.units.length, values.freeUnits.length)
  const [choice, setChoice] = useState<EasyChoice>(() => ({
    room: mine ? 'Mine' : 'ShopFront', widthMm: 5000, depthMm: 4000, door: 'Middle',
    wallTypeId: startWallType(forWalls)?.id ?? null, counterTypeId: startCounterType(active)?.id ?? null, counters: 1, props: 'Mixed',
  }))
  const [look, setLook] = useState({ themeId: values.themeId, floorColourId: values.floorColourId, wallColourId: values.wallColourId })
  const set = (part: Partial<EasyChoice>) => setChoice((c) => ({ ...c, ...part }))

  // The tile is marked at once; the shop follows as soon as it is worked out.
  const wanted = useDeferredValue(choice)
  const { props, colours, themes, backdrops } = library // the library itself is a new object at each render of the page
  const [start] = useState(values)
  const [draw] = useState(() => drawWalls)
  // New props take a colour that shows on the theme's back panel, so the theme goes in first.
  const made = useMemo(() => easyShop({ ...start, themeId: look.themeId }, wanted, draw, unitTypes, { props, colours, themes, backdrops }, propTypes),
    [start, look.themeId, wanted, draw, unitTypes, props, colours, themes, backdrops, propTypes])
  const shop = { ...made, ...look }
  const all = [...shop.walls.flatMap((w) => w.units), ...shop.freeUnits]
  const pieces = all.flatMap((u) => u.placements).reduce((n, p) => n + (p.positions?.length ?? p.quantity), 0)
  const scene = useMemo(() => fromValues({ ...made, ...look }), [made, look])

  const room = choice.room
  const sizes = room === 'Mine' ? [] : READY_SIZES[room]
  const biggest = Math.max(0, ...sizes.map(([w]) => w))
  const activeThemes = themes.filter((t) => t.isActive || String(t.id) === look.themeId)
  const shapes: PictureTile<EasyRoom>[] = [
    ...(mine ? [{ value: 'Mine' as const, label: 'My room', picture: <RoomPicture walls={values.walls.map((w) => ({ lengthMm: Number(w.lengthMm), cornerDegrees: Number(w.cornerDegrees) || 90, entrance: w.openings.filter((o) => o.type === 'Entrance' || o.type === 'Door').map((o) => ({ fromLeftMm: Number(o.fromLeftMm) || 0, widthMm: Number(o.widthMm) || 0 }))[0] ?? null }))} /> }] : []),
    ...SHAPES.map((t) => ({ value: t, label: ROOM_LABELS[t], picture: <RoomPicture walls={easyRoom(t, ...READY_SIZES[t][0]!, 'Middle')} /> })),
  ]
  const feet = (w: number, d: number) => `${mmToFeet(w)} × ${mmToFeet(d)} ft`

  const size = (label: string, key: 'widthMm' | 'depthMm') => {
    const mm = choice[key]
    const step = (by: number) => set({ [key]: Math.min(MAX_ROOM_MM, Math.max(MIN_ROOM_MM, (Math.round(mm / SIZE_STEP_MM) + by) * SIZE_STEP_MM)) })
    return (
      <div className={styles.stepper} role="group" aria-label={label}>
        <span className={styles.stepName}>{label}</span>
        <Button variant="secondary" iconOnly icon={<Minus />} aria-label={`${label} smaller`} disabled={mm <= MIN_ROOM_MM} onClick={() => step(-1)} />
        <LengthInput unit={lengthUnit} valueMm={mm} aria-label={`${label} (${lengthUnit})`} onChangeMm={(to) => to !== null && to >= MIN_ROOM_MM && to <= MAX_ROOM_MM && set({ [key]: to })} />
        <Button variant="secondary" iconOnly icon={<Plus />} aria-label={`${label} bigger`} disabled={mm >= MAX_ROOM_MM} onClick={() => step(1)} />
      </div>
    )
  }

  return (
    <Dialog open roomy stickyFooter onOpenChange={(open) => !open && onClose()} title="Make my shop" onSubmit={() => onUse(shop)}
      footer={
        <>
          <p className={styles.status} role="status">{[count(all.length, 'unit'), count(pieces, 'prop')].join(' · ')}</p>
          <Button variant="ghost" className={styles.cancel} onClick={onClose}>Cancel</Button>
          <Button type="submit" data-first variant="primary" icon={<Check />}>Use this shop</Button>
        </>
      }>
      <div className={styles.layout}>
        <div className={styles.picture}>
          <WithShopPreview shop={scene} library={library} unitTypes={unitTypes} />
        </div>
        <div className={styles.choices}>
          {units > 0 && <Notice tone="warn">{`This replaces the ${count(units, 'unit')} in the design. Undo brings them back.`}</Notice>}
          <section aria-label="Room">
            <h3>Room</h3>
            <PictureTiles aria-label="Room" value={room} options={shapes} onChange={(to) => {
              const from = room === 'Mine' ? null : room
              // A corridor is long and narrow: moving to or from it takes its first ready size; else the size stays.
              const other = to !== 'Mine' && (to === 'Corridor') !== (from === 'Corridor')
              set({ room: to, ...(other ? { widthMm: READY_SIZES[to][0]![0], depthMm: READY_SIZES[to][0]![1] } : {}) })
            }} />
          </section>
          {room !== 'Mine' && (
            <>
              <section aria-label="Size">
                <h3>Size</h3>
                <PictureTiles aria-label="Size" value={`${choice.widthMm}x${choice.depthMm}`} onChange={(v) => {
                  const [widthMm, depthMm] = v.split('x').map(Number) as [number, number]
                  set({ widthMm, depthMm })
                }} options={sizes.map(([w, d]) => ({ value: `${w}x${d}`, label: formatSize([w, d], lengthUnit), meta: feet(w, d), picture: <RoomPicture walls={easyRoom(room, w, d, choice.door)} within={biggest} /> }))} />
                <div className={styles.steppers}>{size('Width', 'widthMm')}{size('Depth', 'depthMm')}</div>
              </section>
              <section aria-label="Door">
                <h3>Door</h3>
                <PictureTiles<Door> aria-label="Door" value={choice.door} onChange={(door) => set({ door })}
                  options={DOORS.map((d) => ({ value: d, label: d, picture: <RoomPicture walls={easyRoom(room, choice.widthMm, choice.depthMm, d)} /> }))} />
              </section>
            </>
          )}
          {forWalls.length > 0 && (
            <section aria-label="Along the walls">
              <h3>Along the walls</h3>
              <PictureTiles aria-label="Along the walls" value={String(choice.wallTypeId ?? '')} onChange={(v) => set({ wallTypeId: v ? Number(v) : null })}
                options={[...forWalls.map((t) => ({ value: String(t.id), label: t.name, picture: <UnitPicture type={t} /> })), { value: '', label: 'Nothing', picture: null }]} />
            </section>
          )}
          {counters.length > 0 && (
            <section aria-label="Counters">
              <h3>Counters</h3>
              <PictureTiles aria-label="How many counters" value={String(choice.counters)} onChange={(v) => set({ counters: Number(v) })}
                options={Array.from({ length: MAX_COUNTERS + 1 }, (_, n) => ({ value: String(n), label: String(n), picture: <CountersPicture count={n} /> }))} />
              {counters.length > 1 && choice.counters > 0 && (
                <PictureTiles aria-label="Counter type" value={String(choice.counterTypeId ?? '')} onChange={(v) => set({ counterTypeId: Number(v) })}
                  options={counters.map((t) => ({ value: String(t.id), label: t.name, picture: <UnitPicture type={t} /> }))} />
              )}
            </section>
          )}
          {props.length > 0 && (
            <section aria-label="Props">
              <h3>Props</h3>
              <PictureTiles aria-label="Props" value={choice.props} onChange={(p) => set({ props: p })} options={PROPS.map((p) => ({ ...p, picture: <PropsPicture kind={p.value} /> }))} />
            </section>
          )}
          <section aria-label="Colours">
            <h3>Colours</h3>
            {activeThemes.length > 0 && (
              <PictureTiles aria-label="Theme" value={look.themeId} onChange={(themeId) => setLook({ ...look, themeId })}
                options={activeThemes.map((t) => ({ value: String(t.id), label: t.name, picture: <ThemePicture theme={t} library={library} /> }))} />
            )}
            {SURFACES.map(({ name, label, surface, part }) => (
              <Field key={name} label={label}>
                <SwatchPicker aria-label={label} options={coloursFor(colours, surface, look[name])} value={look[name]} onChange={(id) => setLook({ ...look, [name]: id })}
                  defaultSwatch={makeLook(library, Number(look.themeId) || null).themeColour(part)} />
              </Field>
            ))}
          </section>
        </div>
      </div>
    </Dialog>
  )
}
