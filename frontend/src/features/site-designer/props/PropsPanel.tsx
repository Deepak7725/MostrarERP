import { useState, type ReactNode } from 'react'
import { useFieldArray, useWatch, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { ChevronDown, Copy, LayoutGrid, PackagePlus, Plus, Trash2 } from 'lucide-react'
import { Button, Field, NumberInput, Select, useToast } from '../../../shared/ui'
import { count } from '../../../shared/lib/count'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { ColourField } from '../LookFields'
import { BasesPanel } from './BasesPanel'
import { TraysPanel } from './TraysPanel'
import { unitFromValues, type Library } from '../scene/look'
import { shelfOf } from '../scene/bases'
import { footprints } from '../scene/overlaps'
import { formatLength, formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import { LengthField, LengthInput } from '../../../shared/length/LengthField'
import { toNumber, type SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { fitWarnings, unitChoices, levelKey, levelLabel, levelsOf, maxFit, piecesOf, propName, shiftPieces, suggestedCount, swapRow, type Level, type PiecePosition, type Spacing, type UnitPath } from './props'
import { PlaceControls } from './PlaceControls'
import { SamePropsDialog } from './SamePropsDialog'
import { FillLevelsDialog } from './FillLevelsDialog'
import { roomOn as roomBeside } from './fillLevels'
import { unitAt } from './copyProps'
import { unitByCode } from '../unitByCode'
import { newPropColour } from './newPropColour'
import { PropChoice } from './PropChoice'
import { ItemLine } from './ItemLine'
import { lineProps, type ItemLines } from './openItem'
import styles from '../SiteDesigns.module.css'

/**
 * The Props tab of the shop design editor (task D.5, docs/06 §3 step 6). Decided 27 Nov 2026 with the owner: pick a unit,
 * then fill one level at a time (deck, shelf or board) with one prop; the count starts at the prop's default per unit,
 * else the most that fit. Each level's props can be counted, recoloured, swapped or removed; single pieces are moved,
 * swapped or removed on the elevation.
 */
export function PropsPanel({ form, unitTypes, library, propTypes, unit, onUnit, check, open, onOpen, onRemove, onArrange }: {
  form: UseFormReturn<SiteDesignValues>
  unitTypes: UnitTypeOption[]
  library: Library
  /** Task F.19: for Fill empty levels' Automatic choice (Necklace, Earring, Ring). */
  propTypes: { id: number; name: string }[]
  /** The unit picked (shared with the elevation, which shows its wall). */
  unit: UnitPath | null
  onUnit: (path: UnitPath) => void
  /** Task F.14: the stick-out guard, run after each nudge. */
  check: () => boolean
  /** Task F.28: the one line open, and removing a line of this unit. */
  open: ItemLines['open']
  onOpen: (unit: UnitPath, item: Parameters<ItemLines['onOpen']>[0]) => void
  onRemove: (unit: UnitPath, item: Parameters<ItemLines['onRemove']>[0]) => void
  /** Task F.52: opens the Arrange box for a row. */
  onArrange: (unit: UnitPath, index: number) => void
}) {
  const values = useWatch({ control: form.control }) as SiteDesignValues
  const choices = unitChoices(values)
  const picked = choices.find((c) => c.path === unit) ?? choices[0]
  const [copying, setCopying] = useState(false)
  const [filling, setFilling] = useState(false)

  if (choices.length === 0) return <p className={styles.meta}>Add units first (Units tab); then fill them with props here.</p>
  const lines: ItemLines = { open, onOpen: (item) => onOpen(picked!.path, item), onRemove: (item) => onRemove(picked!.path, item) }

  return (
    <div className={styles.unitsPanel}>
      <Field label="Unit">
        <Select value={picked!.path} onChange={(e) => onUnit(e.target.value as UnitPath)}>
          {choices.map((c) => <option key={c.path} value={c.path}>{c.label}</option>)}
        </Select>
      </Field>
      {/* Task F.17: copy this unit's props to other units in one go. */}
      {choices.length > 1 && library.props.length > 0 && (
        <Button variant="secondary" size="sm" icon={<Copy />} disabled={!unitAt(values, picked!.path)?.placements?.length}
          onClick={() => setCopying(true)}>Same props on…</Button>
      )}
      {/* Task F.19: one tidy row of a sensible prop on every empty level (whole design or this wall). */}
      {library.props.length > 0 && (
        <Button variant="secondary" size="sm" icon={<PackagePlus />} onClick={() => setFilling(true)}>Fill empty levels…</Button>
      )}
      {filling && <FillLevelsDialog form={form} at={picked!.path} unitTypes={unitTypes} library={library} propTypes={propTypes} onClose={() => setFilling(false)} />}
      {copying && <SamePropsDialog form={form} from={picked!.path} unitTypes={unitTypes} library={library} onClose={() => setCopying(false)} />}
      {library.props.length === 0
        ? <p className={styles.meta}>The prop library is empty. The Owner adds props in Design library → Props.</p>
        : <UnitProps key={picked!.path} lines={lines} form={form} path={picked!.path} unitTypes={unitTypes} library={library} propTypes={propTypes} check={check} onArrange={(k) => onArrange(picked!.path, k)} />}
      <BasesAndTrays key={`b${picked!.path}`} form={form} path={picked!.path as `freeUnits.${number}`} open={open}>
        <BasesPanel lines={lines} form={form} path={picked!.path as `freeUnits.${number}`} unitTypes={unitTypes} library={library} />
        <TraysPanel lines={lines} form={form} path={picked!.path as `freeUnits.${number}`} unitTypes={unitTypes} library={library} check={check} />
      </BasesAndTrays>
    </div>
  )
}

/**
 * Task F.40: props come first, bases and trays wait in one row below. It never hides them silently: it names how many there are and
 * starts open with any; a base or tray tapped in 3D opens it, and a wrong box in it keeps it open.
 */
function BasesAndTrays({ form, path, open: item, children }: { form: UseFormReturn<SiteDesignValues>; path: `freeUnits.${number}`; open: ItemLines['open']; children: ReactNode }) {
  const unit = useWatch({ control: form.control, name: path })
  const [bases, trays] = [unit?.bases ?? [], unit?.trays ?? []]
  const errors = form.getFieldState(path, form.formState).error as { bases?: unknown; trays?: unknown } | undefined
  const [open, setOpen] = useState(bases.length + trays.length > 0)
  const jump = item && item.kind !== 'placement' ? item.jump : undefined
  const [jumped, setJumped] = useState<number>()
  if (jump !== jumped) {
    setJumped(jump)
    if (jump) setOpen(true)
  }
  if ((errors?.bases || errors?.trays) && !open) setOpen(true)
  const counts = [bases.length && count(bases.length, 'base'), trays.length && count(trays.reduce((n, t) => n + (Number(t.count) || 0), 0), 'tray')].filter(Boolean).join(', ')
  return (
    <details className={styles.moreOptions} open={open}>
      {/* The tap goes through the state only: left to the browser, the row and the state could disagree and a tap in 3D would not open it. */}
      <summary onClick={(e) => { e.preventDefault(); setOpen(!open) }}><ChevronDown className={styles.moreIcon} aria-hidden />{`Bases and trays${counts ? ` · ${counts}` : ''}`}</summary>
      <div className={styles.unitsPanel}>{children}</div>
    </details>
  )
}

function UnitProps({ form, path, unitTypes, library, propTypes, check, lines, onArrange }: { onArrange: (index: number) => void; lines: ItemLines; form: UseFormReturn<SiteDesignValues>; path: UnitPath; unitTypes: UnitTypeOption[]; library: Library; propTypes: { id: number; name: string }[]; check: () => boolean }) {
  const lengthUnit = useLengthUnit()
  const p = path as `freeUnits.${number}`
  const placements = useFieldArray({ control: form.control, name: `${p}.placements`, keyName: 'key' })
  const unit = useWatch({ control: form.control, name: p })
  if (!unit) return null
  const glass = unitTypes.find((t) => t.id === Number(unit.unitTypeId))?.glass ?? 'Front'
  const scene = unitFromValues(unit)
  const levels = levelsOf(scene, glass)
  // 21 Dec 2026: on a level that also holds trays, bases or boards, new props fill the widest free stretch (as margins).
  const taken = footprints(scene, glass, library.props)
  const roomOn = (level: Level) => roomBeside(level, taken, glass)
  const list = (unit.placements ?? []).map((pl, k) => ({ pl, k }))
  const gone = list.filter(({ pl }) => !levels.some((l) => levelKey(l) === levelKey(pl)))
  const errors = (path.startsWith('walls')
    ? form.formState.errors.walls?.[Number(path.split('.')[1])]?.units?.[Number(path.split('.')[3])]
    : form.formState.errors.freeUnits?.[Number(path.split('.')[1])])?.placements

  const fill = (level: Level, propId: number, quantity: number) => {
    const { marginLeftMm, marginRightMm } = roomOn(level)
    placements.append({
      id: null, propId, shelf: level.shelf, board: level.board, onBase: level.onBase ?? 0, quantity, positions: null,
      bodyColourId: newPropColour(library, Number(form.getValues('themeId')) || null, scene, glass, level), metalColourId: null, // task F.40
      ...(marginLeftMm !== undefined ? { marginLeftMm, marginRightMm } : {}),
    })
  }
  // Task E.7: a Dikko board's empty rows can be filled in one go (e.g. 4 necks on each of 3 rows).
  const emptyRows = levels.filter((l) => l.hang && !list.some(({ pl }) => levelKey(pl) === levelKey(l)))
  // Task E.7: the filled rows (Auto) change together: one count per row and one spacing.
  const filledRows = list.filter(({ pl }) => !pl.positions && levels.some((l) => l.hang && levelKey(l) === levelKey(pl)))
  const applyRows = (v: RowSettings) => filledRows.forEach(({ k }) => {
    const at = `${p}.placements.${k}` as const
    if (v.quantity) form.setValue(`${at}.quantity`, v.quantity, { shouldDirty: true, shouldValidate: true })
    form.setValue(`${at}.marginLeftMm`, v.marginLeftMm, { shouldDirty: true })
    form.setValue(`${at}.marginRightMm`, v.marginRightMm, { shouldDirty: true })
    form.setValue(`${at}.gapMm`, v.gapMm, { shouldDirty: true })
  })

  const row = (k: number) => (
    <PlacementRow key={placements.fields[k]?.key ?? k} form={form} path={`${p}.placements.${k}`} library={library} levels={levels}
      error={errors?.[k] ? 'Check these props.' : null} onRemove={() => lines.onRemove({ kind: 'placement', index: k })} line={lineProps(lines, 'placement', k, !!errors?.[k])} check={check} onArrange={() => onArrange(k)}
      beside={(level) => {
        const others = footprints({ ...scene, placements: scene.placements.filter((_, j) => j !== k) }, glass, library.props)
        const { marginLeftMm, marginRightMm } = roomBeside(level, others.map((f) => (f.kind === 'prop' ? { ...f, owner: 'other props' } : f)), glass)
        return marginLeftMm !== undefined ? { marginLeftMm, marginRightMm } : {}
      }} />
  )

  return (
    <>
      {typeof errors?.message === 'string' && <p className={styles.rowError}>{errors.message}</p>}
      {levels.length === 0 && <p className={styles.meta}>Give the unit its width, height and depth first.</p>}
      {filledRows.length > 1 && (
        <section className={styles.wall} aria-label="All rows">
          <div className={styles.unitsHead}>
            <h3 className={styles.unitsTitle}>All rows</h3>
            <span className={styles.meta}>{filledRows.length} filled rows · change them together</span>
          </div>
          <AllRows key={filledRows.map(({ k }) => k).join()} first={filledRows[0]!.pl} onApply={applyRows} />
        </section>
      )}
      {emptyRows.length > 1 && (
        <section className={styles.wall} aria-label="Every row">
          <div className={styles.unitsHead}>
            <h3 className={styles.unitsTitle}>Every empty row</h3>
            <span className={styles.meta}>{emptyRows.length} rows · the same prop and count on each</span>
          </div>
          <FillRow level={{ ...emptyRows[0]!, label: 'each row' }} props={library.props} propTypes={propTypes} onFill={(propId, quantity) => emptyRows.forEach((l) => fill(l, propId, quantity))} />
        </section>
      )}
      {/* With bases, their tops come first (props usually stand on them); the deck is what is left beside them. */}
      {[...levels.filter((l) => l.onBase), ...levels.filter((l) => !l.onBase)].map((level) => {
        const here = list.filter(({ pl }) => levelKey(pl) === levelKey(level))
        // Task F.36: a base may stand on a shelf too, so its top says where.
        const own = scene.bases ?? []
        const label = level.onBase ? `${level.label}${shelfOf(own, level.onBase - 1) ? ` (on shelf ${shelfOf(own, level.onBase - 1)})` : ''}`
          : !level.board && own.some((b) => !b.onBase && (b.shelf ?? 0) === level.shelf) ? `${level.label} (beside the bases)` : level.label
        return (
          <section key={levelKey(level)} className={styles.wall} aria-label={label}>
            <div className={styles.unitsHead}>
              <h3 className={styles.unitsTitle}>{label}</h3>
              <span className={styles.meta}>
                {formatSize([level.x1 - level.x0, level.z1 - level.z0], lengthUnit)}{Number.isFinite(level.clear) ? ` · ${formatLength(Math.floor(level.clear), lengthUnit)} high` : ''}
              </span>
            </div>
            {here.length > 0
              ? <ul className={styles.unitList}>{here.map(({ k }) => row(k))}</ul>
              : <FillRow level={roomOn(level)} props={library.props} propTypes={propTypes} onFill={(propId, quantity) => fill(level, propId, quantity)} />}
          </section>
        )
      })}
      {gone.length > 0 && (
        <section className={styles.wall} aria-label="Props on levels no longer on the unit">
          <h3 className={styles.unitsTitle}>Not on a level</h3>
          <ul className={styles.unitList}>{gone.map(({ k }) => row(k))}</ul>
        </section>
      )}
    </>
  )
}

/** An empty level: pick a prop and a count, then Fill. */
function FillRow({ level, props, propTypes, onFill }: { level: Level; props: DesignProp[]; propTypes: { id: number; name: string }[]; onFill: (propId: number, quantity: number) => void }) {
  const [prop, setProp] = useState<DesignProp>()
  const [quantity, setQuantity] = useState<number | null>(null)
  return (
    <div className={styles.addUnit}>
      <PropChoice level={level} props={props} propTypes={propTypes} value={prop} onChange={(next) => { setProp(next); setQuantity(suggestedCount(level, next)) }} />
      <label className={styles.countLabel}>
        How many
        <NumberInput aria-label={`How many on ${level.label}`} className={styles.countInput} inputMode="numeric" value={quantity ?? ''} onChange={(e) => setQuantity(toNumber(e.target.value))} />
      </label>
      <Button variant="secondary" size="sm" icon={<Plus />} disabled={!prop || !quantity || quantity < 1 || quantity > 500} onClick={() => onFill(prop!.id, quantity!)}>Fill</Button>
      {prop && <span className={styles.meta}>Room for {maxFit(level, prop)}{'marginLeftMm' in level ? ' beside what is here' : ''}</span>}
    </div>
  )
}

/** One group of props on a level: count (or "moved by hand"), colours, swap and remove, with its warnings. */
function PlacementRow({ form, path, library, levels, error, onRemove, onArrange, check, beside, line }: {
  form: UseFormReturn<SiteDesignValues>
  path: `freeUnits.${number}.placements.${number}`
  library: Library
  levels: Level[]
  error: string | null
  onRemove: () => void
  onArrange: () => void
  check: () => boolean
  /** The margins that keep props clear of what else stands on the level (trays, bases, another row). */
  beside: (level: Level) => Spacing
  line: ReturnType<typeof lineProps>
}) {
  const lengthUnit = useLengthUnit()
  const toast = useToast()
  const [more, setMore] = useState(false)
  const pl = useWatch({ control: form.control, name: path })
  if (!pl) return null
  const prop = library.props.find((x) => x.id === pl.propId)
  const name = propName(prop)
  const placement = { ...pl, quantity: Number(pl.quantity) || 0 }
  const badMargin = (['marginLeftMm', 'marginRightMm', 'gapMm'] as const).some((box) => form.getFieldState(`${path}.${box}`, form.formState).invalid) // its box must be in sight
  const warnings = fitWarnings(placement, levels, prop)
  const level = levels.find((l) => levelKey(l) === levelKey(pl))
  const swapTo = library.props.filter((x) => x.isActive || x.id === pl.propId)
  // Task F.14: nudge on a flat level (not a Dikko row, not an L counter's two arms); props then stand where placed.
  const placeable = !!level && !level.arm2 && !level.hang && !!prop?.lengthMm && !!prop.widthMm
  const pieces = () => piecesOf(form.getValues(path), levels, prop)
  const setPositions = (positions: PiecePosition[] | null) => form.setValue(`${path}.positions`, positions, { shouldDirty: true })
  // Task F.49: a bigger prop may lower the count; said once, with Undo.
  const swap = (propId: number) => {
    const next = library.props.find((x) => x.id === propId)
    if (!next) return
    const was = { propId: pl.propId, quantity: pl.quantity, positions: pl.positions, marginLeftMm: pl.marginLeftMm, marginRightMm: pl.marginRightMm }
    const to = swapRow(placement, levels, next, level && beside(level))
    const put = (at: typeof path, v: typeof was) => {
      form.setValue(`${at}.propId`, v.propId, { shouldDirty: true })
      form.setValue(`${at}.quantity`, v.quantity, { shouldDirty: true })
      form.setValue(`${at}.positions`, v.positions, { shouldDirty: true })
      form.setValue(`${at}.marginLeftMm`, v.marginLeftMm, { shouldDirty: true })
      form.setValue(`${at}.marginRightMm`, v.marginRightMm, { shouldDirty: true })
    }
    const had = pl.positions?.length ?? placement.quantity
    const fewer = to.quantity < had
    const spread = !!pl.positions && !to.positions
    put(path, { ...was, ...to, quantity: fewer || spread ? to.quantity : pl.quantity })
    if (!check() || (!fewer && !spread)) return
    const [unitPath, k] = path.split('.placements.') as [UnitPath, string]
    const code = unitAt(form.getValues(), unitPath)?.code ?? null
    toast({
      tone: 'info',
      title: fewer ? `Only ${to.quantity} fit: count lowered from ${had}` : 'Arranged evenly: the new ones did not fit where the old ones stood',
      action: { label: 'Undo', onClick: () => {
        const now = unitByCode(form, unitPath, code)
        const at = `${now}.placements.${k}` as typeof path
        const there = now && form.getValues(at)
        // Rows may have gone or changed since: only the row as the swap left it.
        if (there && there.propId === propId && levelKey(there) === levelKey(pl) && Number(there.quantity) === to.quantity) put(at, was)
        else toast({ tone: 'error', title: 'Swap not undone', description: 'These props were changed or removed since.' })
      } },
    })
  }
  return (
    <ItemLine title={`${pl.positions?.length ?? placement.quantity} × ${name}`} {...line} problem={[error, ...warnings].filter(Boolean).join(' ') || null}
      detail={prop && <>{prop.lengthMm && prop.widthMm && prop.heightMm ? formatSize([prop.lengthMm, prop.widthMm, prop.heightMm], lengthUnit) : ''}{prop.source === 'PhotoCard' ? ' · Needs 3D model' : ''}</>}
      action={<Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name} from ${levelLabel(pl)}`} onClick={onRemove} />}>
      {pl.positions
        ? (
          <span className={styles.addUnit}>
            <span className={styles.meta}>{pl.positions.length} placed by hand</span>
            <Button variant="ghost" size="sm" onClick={() => setPositions(null)}>Spread evenly</Button>
          </span>
        )
        : (
          <Field label="Count" className={styles.countField}>
            <NumberInput inputMode="numeric" {...form.register(`${path}.quantity`, { setValueAs: toNumber })} />
          </Field>
        )}
      {level && !!prop?.lengthMm && !!prop.widthMm && <Button variant="secondary" icon={<LayoutGrid />} onClick={onArrange}>Arrange…</Button>}
      <Field label="Swap for">
        <Select value={pl.propId} onChange={(e) => swap(Number(e.target.value))}>
          {swapTo.map((x) => <option key={x.id} value={x.id}>{propName(x)}</option>)}
        </Select>
      </Field>
      {/* Task E.7: the spacing across the level, seen at once in the views; blank = automatic. Not on an L counter's two arms. */}
      {!pl.positions && level && !level.arm2 && (
        <details className={styles.moreOptions} open={more || badMargin} onToggle={(e) => setMore(e.currentTarget.open)}>
          <summary><ChevronDown className={styles.moreIcon} aria-hidden />More options</summary>
          <div className={styles.propColours}>
            <LengthField form={form} name={`${path}.marginLeftMm`} label="Left margin" hint="Blank = even" />
            <LengthField form={form} name={`${path}.marginRightMm`} label="Right margin" hint="Blank = even" />
            <LengthField form={form} name={`${path}.gapMm`} label="Between props" hint="Blank = even" />
          </div>
        </details>
      )}
      {placeable && (
        <PlaceControls name={name} frontBack check={check}
          onNudge={(dx, dz) => setPositions(shiftPieces(pieces(), dx, dz))} />
      )}
      <div className={styles.propColours}>
        <ColourField form={form} name={`${path}.bodyColourId` as FieldPath<SiteDesignValues>} label="Body" surface="Prop" part="propBody" library={library} />
        <ColourField form={form} name={`${path}.metalColourId` as FieldPath<SiteDesignValues>} label="Metal" surface="Prop" part="propMetal" library={library} />
      </div>
    </ItemLine>
  )
}

interface RowSettings {
  quantity: number | null
  marginLeftMm: number | null
  marginRightMm: number | null
  gapMm: number | null
}

/**
 * Task E.7: a count per row and the spacing, put on every filled row of a Dikko board with Apply. Starts from the first row's
 * values; a blank count keeps each row's count, a blank spacing box means even.
 */
function AllRows({ first, onApply }: { first: { quantity: number; marginLeftMm?: number | null; marginRightMm?: number | null; gapMm?: number | null }; onApply: (v: RowSettings) => void }) {
  const unit = useLengthUnit()
  const [v, setV] = useState<RowSettings>({
    quantity: Number(first.quantity) || null, marginLeftMm: first.marginLeftMm ?? null, marginRightMm: first.marginRightMm ?? null, gapMm: first.gapMm ?? null,
  })
  const length = (label: string, key: 'marginLeftMm' | 'marginRightMm' | 'gapMm') => (
    <Field label={`${label} (${unit})`} hint="Blank = even">
      <LengthInput unit={unit} valueMm={v[key]} onChangeMm={(mm) => setV({ ...v, [key]: mm })} />
    </Field>
  )
  return (
    <div className={styles.propColours}>
      <Field label="On each row" className={styles.countField}>
        <NumberInput inputMode="numeric" value={v.quantity ?? ''} onChange={(e) => setV({ ...v, quantity: toNumber(e.target.value) })} />
      </Field>
      {length('Left margin', 'marginLeftMm')}
      {length('Right margin', 'marginRightMm')}
      {length('Between props', 'gapMm')}
      <Button variant="secondary" size="sm" icon={<LayoutGrid />} disabled={v.quantity !== null && (v.quantity < 1 || v.quantity > 500)} onClick={() => onApply(v)}>Apply to all rows</Button>
    </div>
  )
}
