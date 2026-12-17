import { useFieldArray, useWatch, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { Layers, Plus, Trash2 } from 'lucide-react'
import { Button, Field, NumberInput, Select } from '../../../shared/ui'
import { formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import { LengthField } from '../../../shared/length/LengthField'
import { ColourField } from '../LookFields'
import { unitFromValues, type Library } from '../scene/look'
import {
  BASE_PRESETS, BASE_PRINT_NAMES, BASE_PRINTS, BASE_SHAPE_NAMES, BASE_SHAPES, baseWarnings, basesNotAllowed, DEFAULT_STEP_MM, MAX_BASES, withoutBase, withSubBase, type SceneBase,
} from '../scene/bases'
import { toNumber, type SiteDesignValues, type UnitValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import styles from '../SiteDesigns.module.css'

type BaseValues = UnitValues['bases'][number]

/** A new sub-base: a small block, the size of the reference pictures' risers. */
const SUB_BASE = { shape: 'Rectangle', widthMm: 120, depthMm: 120, heightMm: 50, tiers: 1, stepMm: DEFAULT_STEP_MM } as const

const fresh = (b: Omit<SceneBase, 'onBase' | 'colourId' | 'printBackdropId' | 'printOn'>, onBase = 0): BaseValues =>
  ({ id: null, onBase, colourId: null, printBackdropId: null, printOn: 'None', ...b })

/**
 * Task E.8a (owner, 17 Dec 2026): the bases on the picked unit's deck, at the top of the Props tab. One tap adds a
 * ready-made base (sizes from the reference pictures), then any size, shape, tiers, colour and printed design can be
 * changed. Bases spread evenly across the deck and sub-bases across their base; moving them by hand comes with E.8b.
 */
export function BasesPanel({ form, path, unitTypes, library }: {
  form: UseFormReturn<SiteDesignValues>
  path: `freeUnits.${number}`
  unitTypes: UnitTypeOption[]
  library: Library
}) {
  const lengthUnit = useLengthUnit()
  const array = useFieldArray({ control: form.control, name: `${path}.bases`, keyName: 'key' })
  const unit = useWatch({ control: form.control, name: path })
  if (!unit) return null
  const bases = unit.bases ?? []
  const glass = unitTypes.find((t) => t.id === Number(unit.unitTypeId))?.glass ?? 'Front'
  const scene = unitFromValues(unit)
  const why = basesNotAllowed(scene)
  const warnings = baseWarnings(scene, glass, scene.bases ?? [])
  const errors = (path.startsWith('walls')
    ? form.formState.errors.walls?.[Number(path.split('.')[1])]?.units?.[Number(path.split('.')[3])]
    : form.formState.errors.freeUnits?.[Number(path.split('.')[1])])?.bases
  const replace = (next: BaseValues[]) => array.replace(next)
  const full = bases.length >= MAX_BASES

  return (
    <section className={styles.wall} aria-label="Bases">
      <div className={styles.unitsHead}>
        <h3 className={styles.unitsTitle}>Bases</h3>
        <span className={styles.meta}>{bases.length ? `${bases.filter((b) => b.onBase === 0).length} on the deck · ${bases.filter((b) => b.onBase > 0).length} sub-bases` : 'Stands and risers on the deck'}</span>
      </div>
      {why && (bases.length ? <p className={styles.rowError}>{why}</p> : <p className={styles.meta}>{why}</p>)}
      {typeof errors?.message === 'string' && errors.message !== why && <p className={styles.rowError}>{errors.message}</p>}
      {bases.length > 0 && (
        <ul className={styles.unitList}>
          {array.fields.map((f, k) => (
            <BaseRow key={f.key} form={form} path={`${path}.bases.${k}`} index={k} library={library} lengthUnit={lengthUnit} canAdd={!full}
              fieldErrors={errors?.[k] as FieldErrors | undefined}
              onSubBase={() => replace(withSubBase(bases, k + 1, fresh(SUB_BASE)))}
              onRemove={() => replace(withoutBase(bases, k))} />
          ))}
        </ul>
      )}
      {!why && !full && (
        <div className={styles.addUnit} role="group" aria-label="Add a base">
          {BASE_PRESETS.map((p) => (
            <Button key={p.name} variant="secondary" size="sm" icon={<Plus />} onClick={() => replace([...bases, fresh(p.base)])}>
              {p.name} <span className={styles.meta}>{formatSize([p.base.widthMm, p.base.depthMm, p.base.heightMm], lengthUnit)}</span>
            </Button>
          ))}
        </div>
      )}
      {warnings.length > 0 && <p className={styles.rowError}>{warnings.join(' ')}</p>}
    </section>
  )
}

type FieldErrors = Partial<Record<keyof BaseValues, { message?: string }>>

function BaseRow({ form, path, index, library, lengthUnit, canAdd, fieldErrors: e, onSubBase, onRemove }: {
  form: UseFormReturn<SiteDesignValues>
  path: `freeUnits.${number}.bases.${number}`
  index: number
  library: Library
  lengthUnit: ReturnType<typeof useLengthUnit>
  canAdd: boolean
  fieldErrors: FieldErrors | undefined
  onSubBase: () => void
  onRemove: () => void
}) {
  const b = useWatch({ control: form.control, name: path })
  if (!b) return null
  const name = b.onBase > 0 ? `Sub-base ${index + 1} · on base ${b.onBase}` : `Base ${index + 1}`
  const designs = library.backdrops.filter((x) => x.isActive || x.id === b.printBackdropId)
  const set = <K extends keyof BaseValues>(key: K, value: BaseValues[K]) => form.setValue(`${path}.${key}` as FieldPath<SiteDesignValues>, value as never, { shouldDirty: true })
  return (
    <li className={styles.unitRow}>
      <span className={styles.unitSummary}>
        <strong>{name}</strong>
        <span className={styles.meta}>{BASE_SHAPE_NAMES[b.shape]}{Number(b.tiers) > 1 ? ` · ${b.tiers} tiers` : ''} · {formatSize([Number(b.widthMm), b.shape === 'Round' ? Number(b.widthMm) : Number(b.depthMm), Number(b.heightMm)], lengthUnit)}</span>
      </span>
      <span className={styles.wallActions}>
        {b.onBase === 0 && canAdd && <Button variant="ghost" size="sm" icon={<Layers />} onClick={onSubBase}>Add sub-base</Button>}
        <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name}`} onClick={onRemove} />
      </span>
      <div className={styles.propColours}>
        <Field label="Shape">
          <Select value={b.shape} onChange={(ev) => set('shape', ev.target.value as BaseValues['shape'])}>
            {BASE_SHAPES.map((s) => <option key={s} value={s}>{BASE_SHAPE_NAMES[s]}</option>)}
          </Select>
        </Field>
        <LengthField form={form} name={`${path}.widthMm`} label={b.shape === 'Round' ? 'Across' : 'Width'} error={e?.widthMm?.message} />
        {b.shape !== 'Round' && <LengthField form={form} name={`${path}.depthMm`} label="Depth" error={e?.depthMm?.message} />}
        <LengthField form={form} name={`${path}.heightMm`} label="Height" hint={Number(b.tiers) > 1 ? 'All tiers together' : undefined} error={e?.heightMm?.message} />
        <Field label="Tiers" hint="1 = a plain block" className={styles.countField} error={e?.tiers?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${path}.tiers`, { setValueAs: toNumber })} />
        </Field>
        {Number(b.tiers) > 1 && <LengthField form={form} name={`${path}.stepMm`} label="Step in" hint="Each tier smaller all round" error={e?.stepMm?.message} />}
      </div>
      <div className={styles.propColours}>
        <ColourField form={form} name={`${path}.colourId` as FieldPath<SiteDesignValues>} label="Colour" surface="Board" part="board" library={library} />
        <Field label="Printed design">
          <Select value={b.printOn} onChange={(ev) => set('printOn', ev.target.value as BaseValues['printOn'])}>
            {BASE_PRINTS.map((p) => <option key={p} value={p}>{BASE_PRINT_NAMES[p]}</option>)}
          </Select>
        </Field>
        {b.printOn !== 'None' && (
          <Field label="Picture" hint="From the backdrop library" error={e?.printBackdropId?.message}>
            <Select value={b.printBackdropId ?? ''} onChange={(ev) => set('printBackdropId', ev.target.value ? Number(ev.target.value) : null)}>
              <option value="">Choose a picture…</option>
              {designs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </Select>
          </Field>
        )}
      </div>
    </li>
  )
}
