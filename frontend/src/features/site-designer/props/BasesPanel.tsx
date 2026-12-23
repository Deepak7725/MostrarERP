import { useFieldArray, useWatch, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { Layers, LayoutGrid, Plus, Trash2 } from 'lucide-react'
import { Button, Field, MoneyInput, NumberInput, Select, useToast } from '../../../shared/ui'
import type { BaseType } from '../../design-library/designLibraryApi'
import { formatSize, mmToUnit, useLengthUnit } from '../../../shared/length/lengthUnit'
import { LengthField, LengthInput } from '../../../shared/length/LengthField'
import { ColourField } from '../LookFields'
import { unitFromValues, type Library } from '../scene/look'
import { baseOnShelf, newBaseAt, spreadBases } from '../scene/overlaps'
import {
  BASE_PRINT_NAMES, BASE_PRINTS, BASE_SHAPE_NAMES, BASE_SHAPES, baseGrounds, baseWarnings, basesNotAllowed, DEFAULT_STEP_MM, fromLeftOf, baseName, MAX_BASES, numbersAfterRemoving, propsAfterMove,
  propsRenumbered, shelfOf, subBaseAt, traysRenumbered, withoutBase, withSubBase, type SceneBase,
} from '../scene/bases'
import { toNumber, type SiteDesignValues, type UnitValues } from '../siteDesignSchema'
import type { Placement } from './props'
import type { UnitTypeOption } from '../siteDesignsApi'
import { unitByCode } from '../unitByCode'
import { ItemLine } from './ItemLine'
import { lineProps, type ItemLines } from './openItem'
import styles from '../SiteDesigns.module.css'

type BaseValues = UnitValues['bases'][number]

/** A sub-base when the library has no sub-base type (a small block, unpriced). */
const SUB_BASE = { shape: 'Rectangle', widthMm: 120, depthMm: 120, heightMm: 50, tiers: 1, stepMm: DEFAULT_STEP_MM } as const

/** A new base from a library base type (task E.8b: its size and its price). */
const fresh = (t: Pick<SceneBase, 'shape' | 'widthMm' | 'depthMm' | 'heightMm' | 'tiers' | 'stepMm'> & { id?: number; rate?: number }, onBase = 0): BaseValues => ({
  id: null, onBase, colourId: null, printBackdropId: null, printOn: 'None',
  shape: t.shape, widthMm: t.widthMm, depthMm: t.depthMm, heightMm: t.heightMm, tiers: t.tiers, stepMm: t.stepMm, baseTypeId: t.id ?? null, rate: t.rate ?? 0,
})

/**
 * Task E.8a (owner, 17 Dec 2026): the bases on the picked unit's deck, at the top of the Props tab. One tap adds a
 * ready-made base (sizes from the reference pictures), then any size, shape, tiers, colour and printed design can be
 * changed. Bases spread evenly across the deck and sub-bases across their base. Task E.8c: From left moves one by hand (props
 * on it move with it; dragging it on the wall elevation does the same), Spread evenly puts them all back; props stand on
 * base tops (the Props tab lists each top as a level). Task F.36: On puts a base on the deck or a shelf, with everything on it.
 */
export function BasesPanel({ form, path, unitTypes, library, lines }: {
  form: UseFormReturn<SiteDesignValues>
  path: `freeUnits.${number}`
  unitTypes: UnitTypeOption[]
  library: Library
  lines: ItemLines
}) {
  const lengthUnit = useLengthUnit()
  const toast = useToast()
  const array = useFieldArray({ control: form.control, name: `${path}.bases`, keyName: 'key' })
  const unit = useWatch({ control: form.control, name: path })
  if (!unit) return null
  const bases = unit.bases ?? []
  const glass = unitTypes.find((t) => t.id === Number(unit.unitTypeId))?.glass ?? 'Front'
  const scene = unitFromValues(unit)
  const notOnDeck = basesNotAllowed(scene)
  const levels = baseGrounds(scene, glass).filter((l) => l.shelf || !notOnDeck)
  const why = !levels.length || bases.some((b) => b.onBase === 0 && !b.shelf) ? notOnDeck : null
  const warnings = baseWarnings(scene, glass, scene.bases ?? [])
  const errors = (path.startsWith('walls')
    ? form.formState.errors.walls?.[Number(path.split('.')[1])]?.units?.[Number(path.split('.')[3])]
    : form.formState.errors.freeUnits?.[Number(path.split('.')[1])])?.bases
  const replace = (next: BaseValues[]) => array.replace(next)
  const addBase = (b: BaseValues) => replace([...bases, { ...b, ...newBaseAt(scene, glass, library.props, b, levels.map((l) => l.shelf)) }])
  const full = bases.length >= MAX_BASES
  const types = (library.baseTypes ?? []).filter((t) => t.isActive)
  const subTypes = types.filter((t) => t.isSubBase)
  const typeName = (id: number | null | undefined) => library.baseTypes?.find((t) => t.id === id)?.name
  // Task E.8c: the props follow their base when bases are added, removed or moved.
  const props = (unit.placements ?? []) as Placement[]
  const setProps = (next: Placement[]) => form.setValue(`${path}.placements`, next as never, { shouldDirty: true })
  const renumberTrays = (to: (no: number) => number, shelf?: number) => form.setValue(`${path}.trays`, traysRenumbered(unit.trays ?? [], to, shelf), { shouldDirty: true })
  const moved = (change: (b: SceneBase, k: number) => SceneBase) => {
    const before = scene.bases ?? []
    const next = before.map(change)
    setProps(propsAfterMove(scene, glass, before, next, props))
    next.forEach((b, k) => { if (b.fromLeftMm !== before[k]!.fromLeftMm) form.setValue(`${path}.bases.${k}.fromLeftMm`, b.fromLeftMm ?? null, { shouldDirty: true }) })
  }

  /** Task F.36: base k and everything on it to the deck (0) or a shelf. */
  const toShelf = (k: number, shelf: number) => {
    const next = baseOnShelf(scene, glass, library.props, k, shelf)
    next.bases.forEach((b, i) => {
      if (i === k) form.setValue(`${path}.bases.${i}.shelf`, shelf, { shouldDirty: true })
      form.setValue(`${path}.bases.${i}.fromLeftMm`, b.fromLeftMm ?? null, { shouldDirty: true })
    })
    setProps(next.placements)
  }

  /** What stood on the base goes to the deck or shelf under it (in 3D it goes with the base). Task F.32: with Undo, like every other bin. */
  const remove = (k: number) => {
    const things = (at: typeof path) => {
      const u = form.getValues(at)
      return structuredClone({ bases: u.bases ?? [], trays: u.trays ?? [], placements: u.placements ?? [] })
    }
    const before = things(path)
    const to = numbersAfterRemoving(bases, k)
    const level = levels.find((l) => l.shelf === shelfOf(bases, k)) ?? levels[0]
    replace(withoutBase(bases, k))
    setProps(propsRenumbered(props, to, level?.shelf))
    renumberTrays(to, level?.shelf)
    lines.onOpen(null) // the lines after it have moved up
    const after = JSON.stringify(things(path))
    const name = baseName(scene.bases ?? [], k)
    const undo = () => {
      const at = unitByCode(form, path, unit.code) as typeof path | null
      if (!at || JSON.stringify(things(at)) !== after) return toast({ tone: 'error', title: `${name} not put back`, description: 'The unit has changed since.' })
      form.setValue(`${at}.bases`, before.bases, { shouldDirty: true })
      form.setValue(`${at}.trays`, before.trays, { shouldDirty: true })
      form.setValue(`${at}.placements`, before.placements, { shouldDirty: true })
    }
    toast({ tone: 'info', title: `${name} removed`, description: [...before.placements, ...before.trays].some((t) => t.onBase && to(Number(t.onBase)) === 0) ? `What stood on it is on ${level?.shelf ? level.label.toLowerCase() : 'the deck'} now.` : undefined, action: { label: 'Undo', onClick: undo } })
  }

  return (
    <section className={styles.wall} aria-label="Bases">
      <div className={styles.unitsHead}>
        <h3 className={styles.unitsTitle}>Bases</h3>
        <span className={styles.meta}>{bases.length ? [[bases.filter((b) => b.onBase === 0 && !b.shelf).length, 'on the deck'], [bases.filter((b) => b.onBase === 0 && b.shelf).length, 'on shelves'], [bases.filter((b) => b.onBase > 0).length, 'sub-bases']].filter(([n, what]) => n || what === 'on the deck').map((x) => x.join(' ')).join(' · ') : 'Stands and risers on the deck or a shelf'}</span>
        {bases.some((b) => b.fromLeftMm != null) && (
          <Button variant="ghost" size="sm" icon={<LayoutGrid />} onClick={() => { const to = spreadBases(scene, glass, library.props); moved((_, k) => to[k]!) }}>Spread evenly</Button>
        )}
      </div>
      {why && (bases.length ? <p className={styles.rowError}>{why}</p> : <p className={styles.meta}>{why}</p>)}
      {typeof errors?.message === 'string' && errors.message !== why && <p className={styles.rowError}>{errors.message}</p>}
      {bases.length > 0 && (
        <ul className={styles.unitList}>
          {array.fields.map((f, k) => (
            <BaseRow key={f.key} form={form} path={`${path}.bases.${k}`} index={k} library={library} lengthUnit={lengthUnit} canAdd={!full}
              fieldErrors={errors?.[k] as FieldErrors | undefined} typeName={typeName} subTypes={subTypes}
              levels={levels.map((l) => ({ shelf: l.shelf, label: l.label }))} shelf={shelfOf(bases, k)} onShelf={(to) => toShelf(k, to)}
              placedMm={levels.some((l) => l.shelf === shelfOf(bases, k)) ? fromLeftOf(scene, glass, scene.bases ?? [], k) : null}
              onMove={(mm) => moved((b, i) => (i === k ? { ...b, fromLeftMm: mm } : b))}
              onSubBase={(t) => {
                const at = subBaseAt(bases, k + 1)
                replace(withSubBase(bases, k + 1, fresh(t ?? SUB_BASE)))
                setProps(propsRenumbered(props, (no) => (no > at ? no + 1 : no)))
                renumberTrays((no) => (no > at ? no + 1 : no))
              }}
              line={lineProps(lines, 'base', k, !!errors?.[k])} onRemove={() => remove(k)} />
          ))}
        </ul>
      )}
      {levels.length > 0 && !full && (
        <div className={styles.addUnit} role="group" aria-label="Add a base">
          {types.filter((t) => !t.isSubBase).map((t) => (
            <Button key={t.id} variant="secondary" size="sm" icon={<Plus />} onClick={() => addBase(fresh(t))}>
              {t.name} <span className={styles.meta}>{formatSize([t.widthMm, t.depthMm, t.heightMm], lengthUnit)}</span>
            </Button>
          ))}
          {types.every((t) => t.isSubBase) && <p className={styles.meta}>No base types are on. The Owner adds them in Design library → Base types.</p>}
        </div>
      )}
      {warnings.length > 0 && <p className={styles.rowError}>{warnings.join(' ')}</p>}
    </section>
  )
}

type FieldErrors = Partial<Record<keyof BaseValues, { message?: string }>>

function BaseRow({ form, path, index, library, lengthUnit, canAdd, fieldErrors: e, typeName, subTypes, levels, shelf, onShelf, placedMm, onMove, onSubBase, onRemove, line }: {
  form: UseFormReturn<SiteDesignValues>
  path: `freeUnits.${number}.bases.${number}`
  index: number
  library: Library
  lengthUnit: ReturnType<typeof useLengthUnit>
  canAdd: boolean
  fieldErrors: FieldErrors | undefined
  typeName: (id: number | null | undefined) => string | undefined
  subTypes: BaseType[]
  /** Task F.36: the levels a base may stand on, and the one this base (a sub-base: its base) is on. */
  levels: { shelf: number; label: string }[]
  shelf: number
  onShelf: (shelf: number) => void
  /** Task E.8c: where it stands now (mm from the left end); null = it cannot stand here. */
  placedMm: number | null
  onMove: (fromLeftMm: number | null) => void
  onSubBase: (type: BaseType | undefined) => void
  onRemove: () => void
  line: ReturnType<typeof lineProps>
}) {
  const b = useWatch({ control: form.control, name: path })
  if (!b) return null
  const name = b.onBase > 0 ? `Sub-base ${index + 1} · on base ${b.onBase}` : `Base ${index + 1}`
  const level = levels.find((l) => l.shelf === shelf)
  const type = typeName(b.baseTypeId)
  const designs = library.backdrops.filter((x) => x.isActive || x.id === b.printBackdropId)
  const set = <K extends keyof BaseValues>(key: K, value: BaseValues[K]) => form.setValue(`${path}.${key}` as FieldPath<SiteDesignValues>, value as never, { shouldDirty: true })
  return (
    <ItemLine title={name} {...line}
      detail={<>{b.onBase ? '' : `${level?.label ?? (shelf ? `Shelf ${shelf} (gone)` : 'Deck')} · `}{type ? `${type} · ` : ''}{BASE_SHAPE_NAMES[b.shape]}{Number(b.tiers) > 1 ? ` · ${b.tiers} tiers` : ''} · {formatSize([Number(b.widthMm), b.shape === 'Round' ? Number(b.widthMm) : Number(b.depthMm), Number(b.heightMm)], lengthUnit)}</>}
      action={<Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name}`} onClick={onRemove} />}>
        {b.onBase === 0 && canAdd && (subTypes.length > 1
          ? (
            <Select aria-label={`Add a sub-base on ${name}`} value="" onChange={(ev) => onSubBase(subTypes.find((t) => t.id === Number(ev.target.value)))}>
              <option value="">Add sub-base…</option>
              {subTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          )
          : <Button variant="ghost" size="sm" icon={<Layers />} onClick={() => onSubBase(subTypes[0])}>Add sub-base</Button>)}
      <div className={styles.propColours}>
        {b.onBase === 0 && (levels.length > 1 || !level) && (
          <Field label="On" hint="Everything on it goes along" error={e?.shelf?.message}>
            <Select value={shelf} onChange={(ev) => onShelf(Number(ev.target.value))}>
              {!level && <option value={shelf}>{shelf ? `Shelf ${shelf} (gone)` : 'Deck (not flat)'}</option>}
              {levels.map((l) => <option key={l.shelf} value={l.shelf}>{l.label}</option>)}
            </Select>
          </Field>
        )}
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
        {placedMm !== null && (
          <Field label={`From left (${lengthUnit})`} hint={b.fromLeftMm == null ? 'Blank = spread evenly' : `From the left end of ${b.onBase ? `base ${b.onBase}'s top` : shelf ? level?.label.toLowerCase() : 'the deck'}`} error={e?.fromLeftMm?.message}>
            <LengthInput unit={lengthUnit} valueMm={b.fromLeftMm ?? null} placeholder={mmToUnit(placedMm, lengthUnit)} onChangeMm={onMove} />
          </Field>
        )}
        <Field label="Price (₹)" hint={type ? `From ${type}; goes on the quotation` : 'Goes on the quotation'} error={e?.rate?.message}>
          <MoneyInput {...form.register(`${path}.rate`, { setValueAs: toNumber })} />
        </Field>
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
    </ItemLine>
  )
}
