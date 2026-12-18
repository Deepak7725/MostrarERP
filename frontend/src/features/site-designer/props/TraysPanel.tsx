import { useFieldArray, useWatch, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { Maximize2, Plus, Trash2 } from 'lucide-react'
import { Button, Checkbox, Field, MoneyInput, NumberInput, Select } from '../../../shared/ui'
import type { TrayType } from '../../design-library/designLibraryApi'
import { formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import { LengthField } from '../../../shared/length/LengthField'
import { ColourField } from '../LookFields'
import { unitFromValues, type Library } from '../scene/look'
import { MAX_TRAY_GROUPS, PAD_NAMES, PAD_TYPES, padText, trayFill, trayLevels, trayNotAllowed, trayWarnings } from '../scene/trays'
import { toNumber, type SiteDesignValues, type UnitValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import styles from '../SiteDesigns.module.css'

type TrayValues = UnitValues['trays'][number]

/** New trays from a library tray type: its size, pads, lid and price, as many as fit (at least 1). */
const fresh = (t: TrayType, shelf: number, count: number): TrayValues => ({
  id: null, shelf, count: Math.max(1, count), padType: t.padType, widthMm: t.widthMm, depthMm: t.depthMm, heightMm: t.heightMm,
  rows: t.rows, columns: t.columns, hasLid: t.hasLid, colourId: null, padColourId: null, trayTypeId: t.id, rate: t.rate,
})

/**
 * Task E.9 (owner, 18 Dec 2026): the trays on the picked unit, below its bases on the Props tab. One tap adds a tray type
 * from the library to the first free level (the deck, else a shelf), as many as fit; then the level, count (Fill = as many
 * as fit), pads, sizes, lid, colours and price can be changed. A level with trays holds only trays.
 */
export function TraysPanel({ form, path, unitTypes, library }: {
  form: UseFormReturn<SiteDesignValues>
  path: `freeUnits.${number}`
  unitTypes: UnitTypeOption[]
  library: Library
}) {
  const lengthUnit = useLengthUnit()
  const array = useFieldArray({ control: form.control, name: `${path}.trays`, keyName: 'key' })
  const unit = useWatch({ control: form.control, name: path })
  if (!unit) return null
  const trays = unit.trays ?? []
  const glass = unitTypes.find((t) => t.id === Number(unit.unitTypeId))?.glass ?? 'Front'
  const scene = unitFromValues(unit)
  const levels = trayLevels(scene, glass).filter((l) => !trayNotAllowed(scene, l.shelf) || trays.some((t) => Number(t.shelf) === l.shelf))
  const types = (library.trayTypes ?? []).filter((t) => t.isActive)
  if (!types.length && !trays.length) return null
  const warnings = trayWarnings(scene, glass, scene.trays ?? [])
  const full = trays.length >= MAX_TRAY_GROUPS
  const typeName = (id: number | null | undefined) => library.trayTypes?.find((t) => t.id === id)?.name
  const errors = (path.startsWith('walls')
    ? form.formState.errors.walls?.[Number(path.split('.')[1])]?.units?.[Number(path.split('.')[3])]
    : form.formState.errors.freeUnits?.[Number(path.split('.')[1])])?.trays
  const add = (t: TrayType) => {
    // The first level with room for it (trays already there count against it), else the first level.
    const level = levels.find((l) => trayFill(scene, glass, { ...t, shelf: l.shelf }) > 0) ?? levels[0]
    const shelf = level?.shelf ?? 0
    array.append(fresh(t, shelf, trays.some((x) => Number(x.shelf) === shelf) ? 1 : trayFill(scene, glass, { ...t, shelf })))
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
              levels={trayLevels(scene, glass).map((l) => ({ shelf: l.shelf, label: l.label }))} typeName={typeName}
              fieldErrors={errors?.[k] as FieldErrors | undefined}
              onFill={() => form.setValue(`${path}.trays.${k}.count`, Math.max(1, trayFill(scene, glass, scene.trays![k]!)), { shouldDirty: true })}
              onRemove={() => array.remove(k)} />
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

function TrayRow({ form, path, index, library, lengthUnit, levels, typeName, fieldErrors: e, onFill, onRemove }: {
  form: UseFormReturn<SiteDesignValues>
  path: `freeUnits.${number}.trays.${number}`
  index: number
  library: Library
  lengthUnit: ReturnType<typeof useLengthUnit>
  levels: { shelf: number; label: string }[]
  typeName: (id: number | null | undefined) => string | undefined
  fieldErrors: FieldErrors | undefined
  onFill: () => void
  onRemove: () => void
}) {
  const t = useWatch({ control: form.control, name: path })
  if (!t) return null
  const name = `Trays ${index + 1}`
  const type = typeName(t.trayTypeId)
  const set = <K extends keyof TrayValues>(key: K, value: TrayValues[K]) => form.setValue(`${path}.${key}` as FieldPath<SiteDesignValues>, value as never, { shouldDirty: true })
  const level = levels.find((l) => l.shelf === Number(t.shelf))
  return (
    <li className={styles.unitRow}>
      <span className={styles.unitSummary}>
        <strong>{name}</strong>
        <span className={styles.meta}>
          {t.count} × {type ?? 'Tray'} · {padText({ rows: Number(t.rows), columns: Number(t.columns), padType: t.padType })} · {formatSize([Number(t.widthMm), Number(t.depthMm), Number(t.heightMm)], lengthUnit)}{t.hasLid ? ' · lid' : ''}
        </span>
      </span>
      <span className={styles.wallActions}>
        <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name}`} onClick={onRemove} />
      </span>
      <div className={styles.propColours}>
        <Field label="On" error={e?.shelf?.message}>
          <Select value={t.shelf} onChange={(ev) => set('shelf', Number(ev.target.value))}>
            {!level && <option value={t.shelf}>{t.shelf > 0 ? `Shelf ${t.shelf} (gone)` : 'Deck (gone)'}</option>}
            {levels.map((l) => <option key={l.shelf} value={l.shelf}>{l.label}</option>)}
          </Select>
        </Field>
        <Field label="Trays" className={styles.countField} error={e?.count?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${path}.count`, { setValueAs: toNumber })} />
        </Field>
        <Button variant="ghost" size="sm" icon={<Maximize2 />} onClick={onFill}>Fill</Button>
        <Field label="Price of one (₹)" hint={type ? `From ${type}; pads included` : 'Pads included; goes on the quotation'} error={e?.rate?.message}>
          <MoneyInput {...form.register(`${path}.rate`, { setValueAs: toNumber })} />
        </Field>
      </div>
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
        <Checkbox label="Lid (shown open)" {...form.register(`${path}.hasLid`)} />
      </div>
      <div className={styles.propColours}>
        <ColourField form={form} name={`${path}.colourId` as FieldPath<SiteDesignValues>} label="Tray colour" surface="Board" part="board" library={library} />
        <ColourField form={form} name={`${path}.padColourId` as FieldPath<SiteDesignValues>} label="Pad colour" surface="Prop" part="propBody" library={library} />
      </div>
    </li>
  )
}
