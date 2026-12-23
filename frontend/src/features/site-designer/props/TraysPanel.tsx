import { useFieldArray, useWatch, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { Maximize2, Plus, Trash2 } from 'lucide-react'
import { Button, Field, MoneyInput, NumberInput, Select } from '../../../shared/ui'
import { isWallType } from '../scene/geometry'
import { footprints, freeStretches, inStrip, overlapWarnings, surfaceOf, trayRow } from '../scene/overlaps'
import { levelKey, placeOf, type Level, type Place } from './props'
import { PlaceControls } from './PlaceControls'
import { ItemLine } from './ItemLine'
import { lineProps, type ItemLines } from './openItem'
import type { TrayType } from '../../design-library/designLibraryApi'
import { formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import { LengthField } from '../../../shared/length/LengthField'
import { ColourField } from '../LookFields'
import { unitFromValues, type Library } from '../scene/look'
import { levelOfTray, nudgeTrays, placeTrays, trayGroup, MAX_TRAY_GROUPS, PAD_NAMES, PAD_TYPES, padText, trayFill, trayLevels, trayNotAllowed, trayWarnings } from '../scene/trays'
import { toNumber, type SiteDesignValues, type UnitValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import styles from '../SiteDesigns.module.css'

type TrayValues = UnitValues['trays'][number]

/** New trays from a library tray type on a level (deck, shelf or base top): its size, pads and price, as many as fit (at least 1), lying flat. */
const fresh = (t: TrayType, at: Pick<Level, 'shelf' | 'onBase'>, count: number, fromLeftMm: number | null, fromFrontMm: number | null = null): TrayValues => ({
  id: null, shelf: at.shelf, onBase: at.onBase ?? 0, count: Math.max(1, count), padType: t.padType, widthMm: t.widthMm, depthMm: t.depthMm, heightMm: t.heightMm,
  rows: t.rows, columns: t.columns, colourId: null, padColourId: null, trayTypeId: t.id, rate: t.rate, standing: false, fromLeftMm, fromFrontMm,
})

/**
 * Task E.9 (owner, 18 Dec 2026): the trays on the picked unit, below its bases on the Props tab. One tap adds a tray type
 * from the library to the first free level (the deck, else a shelf), as many as fit; then the level, count (Fill = as many
 * as fit), pads, sizes, colours and price can be changed. Shop visits 21 Dec 2026: a level also holds props and bases, so
 * new trays are packed from the left (From left set), or into the first free gap beside what already stands there, so
 * bases, props and more trays fit beside them; on a showcase they may stand up. Owner, 21 Dec 2026: no lids, and trays may
 * lie flat on a base's top (On: Base 1, Sub-base 2), checked like everything else on that top. Task F.26: when nothing is
 * free from front to back, a row in front of what stands there, else behind it (a deep counter with bases in the middle).
 */
export function TraysPanel({ form, path, unitTypes, library, check, lines }: {
  form: UseFormReturn<SiteDesignValues>
  path: `freeUnits.${number}`
  unitTypes: UnitTypeOption[]
  library: Library
  /** Task F.14: the stick-out guard, run after each nudge. */
  check: () => boolean
  lines: ItemLines
}) {
  const lengthUnit = useLengthUnit()
  const array = useFieldArray({ control: form.control, name: `${path}.trays`, keyName: 'key' })
  const unit = useWatch({ control: form.control, name: path })
  if (!unit) return null
  const trays = unit.trays ?? []
  const glass = unitTypes.find((t) => t.id === Number(unit.unitTypeId))?.glass ?? 'Front'
  const scene = unitFromValues(unit)
  const levels = trayLevels(scene, glass).filter((l) => !trayNotAllowed(scene, l.shelf, l.onBase) || (scene.trays ?? []).some((t) => levelOfTray([l], t)))
  const types = (library.trayTypes ?? []).filter((t) => t.isActive)
  if (!types.length && !trays.length) return null
  const warnings = trayWarnings(scene, glass, scene.trays ?? [])
  const full = trays.length >= MAX_TRAY_GROUPS
  const typeName = (id: number | null | undefined) => library.trayTypes?.find((t) => t.id === id)?.name
  const errors = (path.startsWith('walls')
    ? form.formState.errors.walls?.[Number(path.split('.')[1])]?.units?.[Number(path.split('.')[3])]
    : form.formState.errors.freeUnits?.[Number(path.split('.')[1])])?.trays
  // What already stands on a tray level (deck = s0, shelf n = sn, base n's top = an), leaving out one group of trays.
  const taken = footprints(scene, glass, library.props)
  const others = (level: Level, but?: number) => taken.filter((f) => f.surface === surfaceOf(level, glass) && f.owner !== `Trays ${(but ?? -1) + 1}`)
  /** Where a group of trays of this width can start on that level (packed from the left, leaving room beside it), and up to where. */
  const gapFor = (level: Level, widthMm: number, but?: number): { fromLeftMm: number | null; end?: number } | null => {
    const boxes = others(level, but)
    if (!boxes.length) return { fromLeftMm: 0 }
    const gap = freeStretches(boxes, level.x0, level.x1).find(([a, b]) => b - a >= widthMm)
    return gap ? { fromLeftMm: Math.round(gap[0] - level.x0), end: gap[1] } : null
  }
  const add = (t: TrayType) => {
    // The first level with room for it beside what is there, else the first level (the stick-out check then says why).
    for (const l of levels) {
      const gap = gapFor(l, t.widthMm)
      const count = gap ? trayFill(scene, glass, { ...t, shelf: l.shelf, onBase: l.onBase, fromLeftMm: gap.fromLeftMm }, gap.end) : 0
      if (gap && count > 0) return array.append(fresh(t, l, count, gap.fromLeftMm))
      const row = trayFill(scene, glass, { ...t, shelf: l.shelf, onBase: l.onBase, fromLeftMm: 0 }) > 0 ? trayRow(l, others(l), t.widthMm, t.depthMm) : null
      if (row) return array.append(fresh(t, l, row.count, row.fromLeftMm, row.fromFrontMm))
    }
    array.append(fresh(t, levels[0] ?? { shelf: 0 }, 1, null))
  }
  /** Task F.26: where group k goes on another level: as it is when that fits, else the first free gap, else a row in front or behind; null = as it is. */
  const placeOn = (k: number, to: Pick<Level, 'shelf' | 'onBase'>): Pick<TrayValues, 'fromLeftMm' | 'fromFrontMm'> | null => {
    const t = { ...scene.trays![k]!, shelf: to.shelf, onBase: to.onBase ?? 0 }
    const level = levelOfTray(levels, t)
    if (!level || (t.standing && !t.onBase)) return null
    const moved = { ...scene, trays: scene.trays!.map((x, i) => (i === k ? t : x)) }
    if (trayFill(scene, glass, t) >= t.count && !overlapWarnings(moved, glass, library.props).some((w) => w.includes(`Trays ${k + 1} `))) return null
    const gap = gapFor(level, t.widthMm, k)
    if (gap && trayFill(scene, glass, { ...t, fromLeftMm: gap.fromLeftMm, fromFrontMm: null }, gap.end) >= t.count) return { fromLeftMm: gap.fromLeftMm, fromFrontMm: null }
    const row = trayRow(level, others(level, k), t.widthMm, t.depthMm, t.count)
    return row && { fromLeftMm: row.fromLeftMm, fromFrontMm: row.fromFrontMm }
  }
  /** Fill: as many as fit, from where the group starts up to the next thing on the level (a spread group first moves into the first gap). */
  const fill = (k: number) => {
    const t = scene.trays![k]!
    const level = levelOfTray(levels, t)
    const count = (fromLeftMm: number | null | undefined, end?: number) =>
      form.setValue(`${path}.trays.${k}.count`, Math.max(1, trayFill(scene, glass, { ...t, fromLeftMm }, end)), { shouldDirty: true })
    const all = level ? others(level, k) : []
    if (!level || !all.length) return count(t.fromLeftMm)
    // Task F.26: a group with its own From front fills its own row, beside what stands in that strip only.
    const front = t.fromFrontMm != null && !t.standing ? level.z1 - t.fromFrontMm : null
    const boxes = front === null ? all : inStrip(all, front - t.depthMm, front)
    const free = freeStretches(boxes, level.x0, level.x1)
    const start = t.fromLeftMm != null ? level.x0 + t.fromLeftMm : free.find(([a, b]) => b - a >= t.widthMm)?.[0]
    const gap = start === undefined ? undefined : free.find(([a, b]) => start >= a - 1 && start < b)
    if (!gap) return
    const fromLeftMm = t.fromLeftMm ?? Math.round(gap[0] - level.x0)
    if (t.fromLeftMm == null) form.setValue(`${path}.trays.${k}.fromLeftMm`, fromLeftMm, { shouldDirty: true })
    if (front === null) count(fromLeftMm, gap[1])
    else form.setValue(`${path}.trays.${k}.count`, Math.max(1, Math.floor((gap[1] - level.x0 - fromLeftMm) / t.widthMm)), { shouldDirty: true })
  }

  /** Task F.14: Left / Centre / Right / Spread, or null when moved by hand. */
  const placeOfTrays = (k: number) => {
    const t = scene.trays?.[k] // just after Add, the rows (useFieldArray) are one render ahead of the watched unit
    const g = t && trayGroup(scene, glass, t)
    return t && g ? placeOf(g.level, g.box, t.fromLeftMm == null && t.fromFrontMm == null) : null
  }
  const setPlace = (k: number, v: Pick<TrayValues, 'fromLeftMm' | 'fromFrontMm'>) => {
    form.setValue(`${path}.trays.${k}.fromLeftMm`, v.fromLeftMm, { shouldDirty: true })
    form.setValue(`${path}.trays.${k}.fromFrontMm`, v.fromFrontMm, { shouldDirty: true })
  }

  return (
    <section className={styles.wall} aria-label="Trays">
      <div className={styles.unitsHead}>
        <h3 className={styles.unitsTitle}>Trays</h3>
        <span className={styles.meta}>{trays.length ? `${trays.reduce((n, t) => n + (Number(t.count) || 0), 0)} trays` : 'Ring boxes, earring and pendant trays'}</span>
      </div>
      {levels.length === 0 && !trays.length && <p className={styles.meta}>{trayNotAllowed(scene, 0) ?? 'This unit has no level for trays.'}</p>}
      {trays.length > 0 && (
        <ul className={styles.unitList}>
          {array.fields.map((f, k) => (
            <TrayRow key={f.key} form={form} path={`${path}.trays.${k}`} index={k} library={library} lengthUnit={lengthUnit}
              levels={trayLevels(scene, glass).map((l) => ({ key: levelKey(l), label: `${l.label}${l.onShelf ? ` (on shelf ${l.onShelf})` : ''}` }))} typeName={typeName}
              fieldErrors={errors?.[k] as FieldErrors | undefined} canStand={isWallType(glass)}
              onFill={() => fill(k)} check={check}
              onLevel={(to) => { const at = placeOn(k, to); if (at) setPlace(k, at) }}
              place={placeOfTrays(k)} onPlace={(to) => setPlace(k, placeTrays(scene, glass, scene.trays![k]!, to))}
              onNudge={(dx, dz) => { // the latest values: a held arrow steps many times before the next render
                const now = unitFromValues(form.getValues(path))
                setPlace(k, nudgeTrays(now, glass, now.trays![k]!, dx, dz))
              }}
              line={lineProps(lines, 'tray', k, !!errors?.[k])} onRemove={() => lines.onRemove({ kind: 'tray', index: k })} />
          ))}
        </ul>
      )}
      {levels.length > 0 && !full && (
        <div className={styles.addUnit} role="group" aria-label="Add trays">
          {types.map((t) => (
            <Button key={t.id} variant="secondary" size="sm" icon={<Plus />} onClick={() => add(t)}>
              {t.name} <span className={styles.meta}>{formatSize([t.widthMm, t.depthMm, t.heightMm], lengthUnit)}</span>
            </Button>
          ))}
          {!types.length && <p className={styles.meta}>No tray types are on. The Owner adds them in Design library → Tray types.</p>}
        </div>
      )}
      {warnings.length > 0 && <p className={styles.rowError}>{warnings.join(' ')}</p>}
    </section>
  )
}

type FieldErrors = Partial<Record<keyof TrayValues, { message?: string }>>

function TrayRow({ form, path, index, library, lengthUnit, levels, typeName, fieldErrors: e, canStand, onFill, onLevel, onRemove, place, onPlace, onNudge, check, line }: {
  form: UseFormReturn<SiteDesignValues>
  path: `freeUnits.${number}.trays.${number}`
  index: number
  library: Library
  lengthUnit: ReturnType<typeof useLengthUnit>
  levels: { key: string; label: string }[]
  typeName: (id: number | null | undefined) => string | undefined
  fieldErrors: FieldErrors | undefined
  /** The unit has a back panel to lean on (not a counter). */
  canStand: boolean
  onFill: () => void
  /** Task F.26: finds the group a free place on the level it moves to. */
  onLevel: (to: Pick<Level, 'shelf' | 'onBase'>) => void
  onRemove: () => void
  place: Place | null
  onPlace: (place: Place) => void
  onNudge: (dx: number, dz: number) => void
  check: () => boolean
  line: ReturnType<typeof lineProps>
}) {
  const t = useWatch({ control: form.control, name: path })
  if (!t) return null
  const name = `Trays ${index + 1}`
  const type = typeName(t.trayTypeId)
  const set = <K extends keyof TrayValues>(key: K, value: TrayValues[K]) => form.setValue(`${path}.${key}` as FieldPath<SiteDesignValues>, value as never, { shouldDirty: true })
  const key = levelKey({ shelf: Number(t.shelf), board: 0, onBase: Number(t.onBase) || 0 })
  const level = levels.find((l) => l.key === key)
  /** Deck, shelf n (s…) or base n's top (a…); a tray moved onto a base lies flat. */
  const moveTo = (to: string) => {
    const base = to.startsWith('a') ? Number(to.slice(1)) : 0
    onLevel({ shelf: base ? 0 : Number(to.slice(1)), onBase: base })
    set('onBase', base)
    set('shelf', base ? 0 : Number(to.slice(1)))
    if (base) set('standing', false)
  }
  return (
    <ItemLine title={name} {...line}
      detail={<>{level ? `${level.label} · ` : ''}{t.count} × {type ?? 'Tray'} · {padText({ rows: Number(t.rows), columns: Number(t.columns), padType: t.padType })} · {formatSize([Number(t.widthMm), Number(t.depthMm), Number(t.heightMm)], lengthUnit)}{t.standing ? ' · standing' : ''}</>}
      action={<Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name}`} onClick={onRemove} />}>
      <div className={styles.propColours}>
        <Field label="On" error={e?.shelf?.message}>
          <Select value={key} onChange={(ev) => moveTo(ev.target.value)}>
            {!level && <option value={key}>{t.onBase ? `Base ${t.onBase} (its shelf is gone)` : t.shelf > 0 ? `Shelf ${t.shelf} (gone)` : 'Deck (gone)'}</option>}
            {levels.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
          </Select>
        </Field>
        <Field label="Trays" className={styles.countField} error={e?.count?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${path}.count`, { setValueAs: toNumber })} />
        </Field>
        <Button variant="ghost" size="sm" icon={<Maximize2 />} onClick={onFill}>Fill</Button>
        {((canStand && !t.onBase) || t.standing) && (
          <Field label="Lies" error={e?.standing?.message}>
            <Select value={t.standing ? 'Standing' : 'Flat'} onChange={(ev) => {
              set('standing', ev.target.value === 'Standing')
              if (ev.target.value === 'Standing') set('fromFrontMm', null) // standing trays stay against the back
            }}>
              <option value="Flat">Flat</option>
              <option value="Standing">Standing (against the back)</option>
            </Select>
          </Field>
        )}
        <LengthField form={form} name={`${path}.fromLeftMm`} label="From left" hint={t.fromLeftMm == null ? 'Blank = spread across' : 'Packed side by side from here'} error={e?.fromLeftMm?.message} />
        {!t.standing && <LengthField form={form} name={`${path}.fromFrontMm`} label="From front" hint={t.fromFrontMm == null ? 'Blank = the middle' : 'Rows packed going back from here'} error={e?.fromFrontMm?.message} />}
        <Field label="Price of one (₹)" hint={type ? `From ${type}; pads included` : 'Pads included; goes on the quotation'} error={e?.rate?.message}>
          <MoneyInput {...form.register(`${path}.rate`, { setValueAs: toNumber })} />
        </Field>
      </div>
      <PlaceControls name={name} place={place} onPlace={onPlace} onNudge={onNudge} check={check} frontBack={!t.standing} />
      <div className={styles.propColours}>
        <Field label="Pads">
          <Select value={t.padType} onChange={(ev) => set('padType', ev.target.value as TrayValues['padType'])}>
            {PAD_TYPES.map((p) => <option key={p} value={p}>{PAD_NAMES[p]}</option>)}
          </Select>
        </Field>
        <Field label="Rows" className={styles.countField} error={e?.rows?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${path}.rows`, { setValueAs: toNumber })} />
        </Field>
        <Field label="Columns" className={styles.countField} error={e?.columns?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${path}.columns`, { setValueAs: toNumber })} />
        </Field>
        <LengthField form={form} name={`${path}.widthMm`} label="Width" error={e?.widthMm?.message} />
        <LengthField form={form} name={`${path}.depthMm`} label="Depth" error={e?.depthMm?.message} />
        <LengthField form={form} name={`${path}.heightMm`} label="Height" error={e?.heightMm?.message} />
      </div>
      <div className={styles.propColours}>
        <ColourField form={form} name={`${path}.colourId` as FieldPath<SiteDesignValues>} label="Tray colour" surface="Board" part="board" library={library} />
        <ColourField form={form} name={`${path}.padColourId` as FieldPath<SiteDesignValues>} label="Pad colour" surface="Prop" part="propBody" library={library} />
      </div>
    </ItemLine>
  )
}
