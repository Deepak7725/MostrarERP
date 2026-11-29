import { useState } from 'react'
import { useFieldArray, useWatch, type UseFormReturn } from 'react-hook-form'
import { Pencil, Plus, RotateCcw, RotateCw, Rows3, Trash2 } from 'lucide-react'
import { Button, Dialog, Field, Input, NumberInput, Select } from '../../shared/ui'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { mm, tracePlan } from './plan/plan'
import { codeLetter, fillWall, freeStretches, leftovers, nextCode, shiftAfter, snap, turn, TURN_STEP } from './plan/units'
import { TOP_SHAPE_NAMES, TOP_SHAPES, type UnitTypeOption } from './siteDesignsApi'
import { UnitFinishFields } from './LookFields'
import { isWallType } from './scene/geometry'
import type { Library } from './scene/look'
import { newUnit, numeric, toNumber, type SiteDesignValues, type UnitValues } from './siteDesignSchema'
import styles from './SiteDesigns.module.css'

/** Starting pillar width in Fill wall: the CMR sheet's 42 mm (can be changed in the dialog). */
const DEFAULT_PILLAR_MM = 42

interface UnitsPanelProps {
  form: UseFormReturn<SiteDesignValues>
  unitTypes: UnitTypeOption[]
  library: Library
  /** Warnings per unit from unitLayout: per wall per unit, and per free-standing unit. */
  warnings: { wall: string[][][]; free: string[][] }
}

/**
 * The Units tab of the shop design editor (task D.3, docs/06 §3 step 4): per wall, Fill wall and the units on it;
 * below, the free-standing units (counters, islands) with x, y and angle. Each unit opens in a dialog for all its sizes.
 */
export function UnitsPanel({ form, unitTypes, library, warnings }: UnitsPanelProps) {
  const walls = useWatch({ control: form.control, name: 'walls' }) ?? []
  const free = useFieldArray({ control: form.control, name: 'freeUnits', keyName: 'key' })
  const freeValues = useWatch({ control: form.control, name: 'freeUnits' }) ?? []
  const active = unitTypes.filter((t) => t.isActive)
  const [freeType, setFreeType] = useState(() => String((active.find((t) => /counter/i.test(t.name)) ?? active[0])?.id ?? ''))
  const [editing, setEditing] = useState<number | null>(null)

  const usedCodes = () => [...form.getValues('walls').flatMap((w) => w.units.map((u) => u.code)), ...form.getValues('freeUnits').map((u) => u.code)]
  const addFree = () => {
    const type = active.find((t) => String(t.id) === freeType)
    if (!type) return
    // A new counter starts in the middle of the room's outline; drag it into place.
    const xs = walls.length ? centreOf(walls) : { x: 2000, y: 2000 }
    free.append(newUnit(type, nextCode(codeLetter(type.name), usedCodes()), { xMm: xs.x, yMm: xs.y }))
  }

  if (walls.length === 0) return <p className={styles.meta}>Add the walls first; then fill them with units here.</p>

  return (
    <div className={styles.unitsPanel}>
      <p className={styles.meta}>
        Fill wall splits each free stretch of a wall into equal units with pillars between them. Then open any unit to change its name and sizes.
      </p>
      {walls.map((_, i) => (
        <WallUnits key={i} form={form} index={i} unitTypes={unitTypes} library={library} warnings={warnings.wall[i] ?? []} usedCodes={usedCodes} />
      ))}

      <section className={styles.wall} aria-labelledby="free-units">
        <div className={styles.unitsHead}>
          <h3 id="free-units" className={styles.unitsTitle}>Free-standing</h3>
          <span className={styles.meta}>Counters and islands on the floor. Drag them on the plan or type the position (mm from the start of the first wall).</span>
        </div>
        {free.fields.length > 0 && (
          <ul className={styles.unitList}>
            {free.fields.map((row, j) => {
              const u = freeValues[j]
              const err = form.formState.errors.freeUnits?.[j]
              const name = u?.code || u?.name || `Unit ${j + 1}`
              return (
                <li key={row.key} className={styles.unitRow}>
                  <UnitSummary unit={u} unitTypes={unitTypes} />
                  <div className={styles.freeFields}>
                    <Field label="X (mm)" error={err?.xMm?.message}>
                      <NumberInput inputMode="numeric" {...form.register(`freeUnits.${j}.xMm`, { setValueAs: toNumber })} />
                    </Field>
                    <Field label="Y (mm)" error={err?.yMm?.message}>
                      <NumberInput inputMode="numeric" {...form.register(`freeUnits.${j}.yMm`, { setValueAs: toNumber })} />
                    </Field>
                    <Field label="Angle (°)" error={err?.rotationDegrees?.message}>
                      <NumberInput inputMode="numeric" {...form.register(`freeUnits.${j}.rotationDegrees`, { setValueAs: toNumber })} />
                    </Field>
                  </div>
                  <span className={styles.wallActions}>
                    <Button variant="ghost" size="sm" icon={<RotateCcw />} aria-label={`Turn ${name} ${TURN_STEP}° left`}
                      onClick={() => form.setValue(`freeUnits.${j}.rotationDegrees`, turn(Number(u?.rotationDegrees) || 0, -TURN_STEP), { shouldDirty: true })} />
                    <Button variant="ghost" size="sm" icon={<RotateCw />} aria-label={`Turn ${name} ${TURN_STEP}° right`}
                      onClick={() => form.setValue(`freeUnits.${j}.rotationDegrees`, turn(Number(u?.rotationDegrees) || 0, TURN_STEP), { shouldDirty: true })} />
                    <Button variant="ghost" size="sm" icon={<Pencil />} aria-label={`Edit ${name}`} onClick={() => setEditing(j)} />
                    <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name}`} onClick={() => free.remove(j)} />
                  </span>
                  <UnitProblems warnings={warnings.free[j] ?? []} hasError={!!err} />
                </li>
              )
            })}
          </ul>
        )}
        <AddUnit types={active} value={freeType} onChange={setFreeType} onAdd={addFree} label="Add free-standing unit" />
      </section>
      {editing !== null && freeValues[editing] && (
        <UnitDialog form={form} path={`freeUnits.${editing}`} unitTypes={unitTypes} library={library} free onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

/** One wall in the Units tab: Fill wall, its units in order, the left-over per free stretch and "Add unit". */
function WallUnits({ form, index: i, unitTypes, library, warnings, usedCodes }: {
  form: UseFormReturn<SiteDesignValues>
  index: number
  unitTypes: UnitTypeOption[]
  library: Library
  warnings: string[][]
  usedCodes: () => (string | null | undefined)[]
}) {
  const units = useFieldArray({ control: form.control, name: `walls.${i}.units`, keyName: 'key' })
  const wall = useWatch({ control: form.control, name: `walls.${i}` })
  const active = unitTypes.filter((t) => t.isActive)
  const [addType, setAddType] = useState(() => String(active[0]?.id ?? ''))
  const [filling, setFilling] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const length = Number(wall?.lengthMm) || 0
  const openings = (wall?.openings ?? []).map((o) => ({ fromLeftMm: Number(o.fromLeftMm) || 0, widthMm: Number(o.widthMm) || 0 }))
  const values = (wall?.units ?? []).map(numeric)
  const wallName = wall?.name || `Wall ${i + 1}`
  const left = leftovers(length, openings, values)

  const add = () => {
    const type = active.find((t) => String(t.id) === addType)
    if (!type) return
    const last = values[values.length - 1]
    const from = last ? last.fromLeftMm + last.widthMm + last.pillarAfterMm : (freeStretches(length, openings)[0]?.start ?? 0)
    units.append(newUnit(type, nextCode(codeLetter(type.name), usedCodes()), { fromLeftMm: from }))
  }

  // Width or pillar changed in the dialog: the rest of the row in that stretch moves along.
  const closeEditor = (before: { end: number; pillar: number } | null) => {
    if (editing !== null && before) {
      const all = form.getValues(`walls.${i}.units`)
      const u = numeric(all[editing]!)
      const delta = u.fromLeftMm + u.widthMm + u.pillarAfterMm - (before.end + before.pillar)
      const stretch = freeStretches(length, openings).find((s) => u.fromLeftMm >= s.start && u.fromLeftMm < s.end)
      const moved = shiftAfter(all.map(numeric), editing, before.end + before.pillar, delta, stretch?.end ?? length)
      moved.forEach((m, k) => {
        if (m.fromLeftMm !== Number(all[k]!.fromLeftMm)) form.setValue(`walls.${i}.units.${k}.fromLeftMm`, m.fromLeftMm, { shouldDirty: true })
      })
    }
    setEditing(null)
  }

  return (
    <section className={styles.wall} aria-label={`Units on ${wallName}`}>
      <div className={styles.unitsHead}>
        <h3 className={styles.unitsTitle}>{wallName} <span className={styles.meta}>{mm(length)}</span></h3>
        <Button variant="secondary" size="sm" icon={<Rows3 />} onClick={() => setFilling(true)} disabled={length <= 0}>Fill wall</Button>
      </div>
      {units.fields.length > 0 && (
        <ul className={styles.unitList}>
          {units.fields.map((row, j) => {
            const u = wall?.units?.[j]
            const name = u?.code || u?.name || `Unit ${j + 1}`
            return (
              <li key={row.key} className={styles.unitRow}>
                <UnitSummary unit={u} unitTypes={unitTypes} detail={`from ${mm(Number(u?.fromLeftMm) || 0)} · pillar ${Number(u?.pillarAfterMm) || 0}`} />
                <span className={styles.wallActions}>
                  <Button variant="ghost" size="sm" icon={<Pencil />} aria-label={`Edit ${name}`} onClick={() => setEditing(j)} />
                  <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name}`} onClick={() => units.remove(j)} />
                </span>
                <UnitProblems warnings={warnings[j] ?? []} hasError={!!form.formState.errors.walls?.[i]?.units?.[j]} />
              </li>
            )
          })}
        </ul>
      )}
      {left.map((l) => (
        <p key={l.start} className={l.mm < 0 ? styles.rowError : styles.leftover}>
          {left.length > 1 ? `${mm(l.start)} – ${mm(l.end)}: ` : ''}
          {l.mm >= 0 ? `${mm(l.mm)} left over` : `the units run over by ${mm(-l.mm)}`}
        </p>
      ))}
      <AddUnit types={active} value={addType} onChange={setAddType} onAdd={add} label="Add unit" />
      {filling && (
        <FillDialog
          wallName={wallName}
          lengthMm={length}
          openings={openings}
          unitTypes={active}
          existing={units.fields.length}
          onClose={() => setFilling(false)}
          onFill={(type, name, filled) => {
            const used = usedCodes().filter((c) => !(wall?.units ?? []).some((u) => u.code === c))
            const letter = codeLetter(type.name)
            units.replace(filled.map((f) => {
              const code = nextCode(letter, used)
              used.push(code)
              return newUnit(type, code, { name, fromLeftMm: f.fromLeftMm, widthMm: f.widthMm, pillarAfterMm: f.pillarAfterMm })
            }))
            setFilling(false)
          }}
        />
      )}
      {editing !== null && wall?.units?.[editing] && (
        <UnitDialog form={form} path={`walls.${i}.units.${editing}`} unitTypes={unitTypes} library={library} onClose={closeEditor} />
      )}
    </section>
  )
}

/** Fill wall: unit type, name, width and pillar, with a live count and left-over; asks before replacing units. */
function FillDialog({ wallName, lengthMm, openings, unitTypes, existing, onClose, onFill }: {
  wallName: string
  lengthMm: number
  openings: { fromLeftMm: number; widthMm: number }[]
  unitTypes: UnitTypeOption[]
  existing: number
  onClose: () => void
  onFill: (type: UnitTypeOption, name: string, filled: ReturnType<typeof fillWall>) => void
}) {
  const first = unitTypes.find((t) => /wall/i.test(t.name)) ?? unitTypes[0]
  const [typeId, setTypeId] = useState(String(first?.id ?? ''))
  const type = unitTypes.find((t) => String(t.id) === typeId)
  const [name, setName] = useState(first?.name ?? '')
  const [width, setWidth] = useState<number | null>(first?.widthMm ?? null)
  const [pillar, setPillar] = useState<number | null>(DEFAULT_PILLAR_MM)
  const [confirm, setConfirm] = useState(false)
  const filled = width && width > 0 && pillar !== null && pillar >= 0 ? fillWall(lengthMm, openings, width, pillar) : []
  const left = leftovers(lengthMm, openings, filled)
  const ready = !!type && name.trim().length > 0 && filled.length > 0

  if (confirm && type) {
    return (
      <ConfirmDelete
        title={`Replace the ${existing} units on ${wallName}?`}
        description={`They are removed and the wall is filled with ${filled.length} new units. Nothing is saved until you save the design.`}
        action="Replace units"
        onConfirm={async () => onFill(type, name.trim(), filled)}
        onClose={onClose}
      />
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Fill ${wallName}`}
      description={`${mm(lengthMm)} long. Each free stretch between openings is filled on its own, with a pillar between units.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!ready} onClick={() => (existing > 0 ? setConfirm(true) : type && onFill(type, name.trim(), filled))}>
            Fill wall
          </Button>
        </>
      }
    >
      <div className={styles.formGrid}>
        <Field label="Unit type">
          <Select value={typeId} onChange={(e) => {
            const t = unitTypes.find((x) => String(x.id) === e.target.value)
            setTypeId(e.target.value)
            if (t) {
              setWidth(t.widthMm)
              setName(t.name)
            }
          }}>
            {unitTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Name" hint="For example Vessels. Change single units later.">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Unit width (mm)">
          <NumberInput inputMode="numeric" value={width ?? ''} onChange={(e) => setWidth(toNumber(e.target.value))} />
        </Field>
        <Field label="Pillar between units (mm)">
          <NumberInput inputMode="numeric" value={pillar ?? ''} onChange={(e) => setPillar(toNumber(e.target.value))} />
        </Field>
      </div>
      <p className={styles.fillResult} role="status">
        {filled.length > 0
          ? `${filled.length} units · ${left.map((l) => `${mm(l.mm)} left over`).join(', ')}`
          : 'No unit fits. Check the width.'}
      </p>
    </Dialog>
  )
}

/** All of a unit's fields, edited straight in the form; Done closes it (the form is saved with the design). */
function UnitDialog({ form, path, unitTypes, library, free = false, onClose }: {
  form: UseFormReturn<SiteDesignValues>
  path: `walls.${number}.units.${number}` | `freeUnits.${number}`
  unitTypes: UnitTypeOption[]
  library: Library
  free?: boolean
  onClose: (before: { end: number; pillar: number } | null) => void
}) {
  const p = path as `freeUnits.${number}`
  const [before] = useState(() => {
    const u = numeric(form.getValues(p))
    return free ? null : { end: u.fromLeftMm + u.widthMm, pillar: u.pillarAfterMm }
  })
  const unit = useWatch({ control: form.control, name: p })
  const errors = (path.startsWith('walls')
    ? form.formState.errors.walls?.[Number(path.split('.')[1])]?.units?.[Number(path.split('.')[3])]
    : form.formState.errors.freeUnits?.[Number(path.split('.')[1])]) as Partial<Record<keyof UnitValues, { message?: string }>> | undefined
  const num = { setValueAs: toNumber }
  const typeId = Number(unit?.unitTypeId)
  const close = () => onClose(before)

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && close()}
      title={`Unit ${unit?.code || unit?.name || ''}`.trim()}
      description="Sizes in mm. Shelf heights are measured from the top of the base."
      footer={<Button variant="primary" onClick={close}>Done</Button>}
    >
      <div className={styles.unitGrid}>
        <Field label="Name" required error={errors?.name?.message}>
          <Input {...form.register(`${p}.name`)} />
        </Field>
        <Field label="Code" hint="Optional" error={errors?.code?.message}>
          <Input {...form.register(`${p}.code`)} />
        </Field>
        <Field label="Unit type" error={errors?.unitTypeId?.message}>
          <Select {...form.register(`${p}.unitTypeId`, { setValueAs: Number })}>
            {unitTypes.filter((t) => t.isActive || t.id === typeId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Width" error={errors?.widthMm?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${p}.widthMm`, num)} />
        </Field>
        <Field label="Height" error={errors?.heightMm?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${p}.heightMm`, num)} />
        </Field>
        <Field label="Depth" error={errors?.depthMm?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${p}.depthMm`, num)} />
        </Field>
        <Field label="Base height" error={errors?.baseHeightMm?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${p}.baseHeightMm`, num)} />
        </Field>
        <Field label="Glass height" hint="0 = no glass" error={errors?.glassHeightMm?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${p}.glassHeightMm`, num)} />
        </Field>
        <Field label="Shelf heights" hint="For example 400, 800" error={errors?.shelfHeights?.message}>
          <Input inputMode="numeric" {...form.register(`${p}.shelfHeights`)} />
        </Field>
        {isWallType(unitTypes.find((t) => t.id === typeId)?.glass ?? 'Front') && (
          <Field label="Top shape" hint="Arches get a trim in the pillar colour" error={errors?.topShape?.message}>
            <Select {...form.register(`${p}.topShape`)}>
              {TOP_SHAPES.map((s) => <option key={s} value={s}>{TOP_SHAPE_NAMES[s]}</option>)}
            </Select>
          </Field>
        )}
        {!free && (
          <>
            <Field label="From left" hint="mm from the wall's left end" error={errors?.fromLeftMm?.message}>
              <NumberInput inputMode="numeric" {...form.register(`${p}.fromLeftMm`, num)} />
            </Field>
            <Field label="Pillar after" hint="0 = none" error={errors?.pillarAfterMm?.message}>
              <NumberInput inputMode="numeric" {...form.register(`${p}.pillarAfterMm`, num)} />
            </Field>
          </>
        )}
        <Field label="Boards" hint="0 = none" error={errors?.boardCount?.message}>
          <NumberInput inputMode="numeric" {...form.register(`${p}.boardCount`, num)} />
        </Field>
        {Number(unit?.boardCount) > 0 && (
          <>
            <Field label="Board length" error={errors?.boardLengthMm?.message}>
              <NumberInput inputMode="numeric" {...form.register(`${p}.boardLengthMm`, num)} />
            </Field>
            <Field label="Board width" error={errors?.boardWidthMm?.message}>
              <NumberInput inputMode="numeric" {...form.register(`${p}.boardWidthMm`, num)} />
            </Field>
          </>
        )}
      </div>
      <UnitFinishFields form={form} path={path} library={library} />
    </Dialog>
  )
}

/** Code, name, type, width (and a detail line) for a unit row. */
function UnitSummary({ unit, unitTypes, detail }: { unit: UnitValues | undefined; unitTypes: UnitTypeOption[]; detail?: string }) {
  const type = unitTypes.find((t) => t.id === Number(unit?.unitTypeId))
  return (
    <span className={styles.unitSummary}>
      <span className={styles.swatch} style={{ background: type?.planColour }} aria-hidden="true" />
      <span>
        <strong>{unit?.code ? `${unit.code} · ` : ''}{unit?.name}</strong>
        <span className={styles.meta}>
          {' '}{type && type.name !== unit?.name ? `${type.name} · ` : ''}{mm(Number(unit?.widthMm) || 0)}{Number(unit?.boardCount) > 0 ? ` · ${unit!.boardCount} boards ${unit!.boardLengthMm} × ${unit!.boardWidthMm}` : ''}
          {detail ? ` · ${detail}` : ''}
        </span>
      </span>
    </span>
  )
}

function UnitProblems({ warnings, hasError }: { warnings: string[]; hasError: boolean }) {
  if (!hasError && warnings.length === 0) return null
  return (
    <p className={styles.rowError}>
      {hasError ? 'Check this unit: open it to see what is missing. ' : ''}
      {warnings.join(' ')}
    </p>
  )
}

function AddUnit({ types, value, onChange, onAdd, label }: {
  types: UnitTypeOption[]
  value: string
  onChange: (value: string) => void
  onAdd: () => void
  label: string
}) {
  return (
    <div className={styles.addUnit}>
      <Select aria-label={`${label}: unit type`} value={value} onChange={(e) => onChange(e.target.value)}>
        {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </Select>
      <Button variant="ghost" size="sm" icon={<Plus />} onClick={onAdd} disabled={!value}>{label}</Button>
    </div>
  )
}

/** Roughly the middle of the room: the average of the wall corners, in whole 10 mm. */
function centreOf(walls: SiteDesignValues['walls']) {
  const points = tracePlan(walls.map((w) => ({ lengthMm: Number(w.lengthMm) || 0, cornerDegrees: Number(w.cornerDegrees) || 90 }))).points.slice(1)
  return { x: snap(points.reduce((s, p) => s + p.x, 0) / points.length), y: snap(points.reduce((s, p) => s + p.y, 0) / points.length) }
}
