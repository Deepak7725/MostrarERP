import { ArmFields, DeckFields, FaceFields, FittingFields } from './FittingFields'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useFieldArray, useWatch, type UseFormReturn } from 'react-hook-form'
import { ChevronDown, Copy, CopyPlus, Pencil, Plus, RotateCcw, RotateCw, Rows3, Trash2 } from 'lucide-react'
import { Button, Checkbox, Dialog, Field, Input, NumberInput, Select, useToast, WorkspaceGroupHead } from '../../shared/ui'
import { mm, tracePlan } from './plan/plan'
import { LengthField, LengthInput, ShelfField } from '../../shared/length/LengthField'
import { useLengthUnit } from '../../shared/length/lengthUnit'
import { behind, besideSpots, codeLetter, copyOnto, cornerClearance, fillWall, fillWithTowers, freeSpot, freeStretches, freeTypes, isCounter, isDrawerUnit, leftovers, nextCode, rowAfterEdit, snap, turn, TURN_STEP, wallTypes, type UnitBefore } from './plan/units'
import { shapeChoices, type UnitTypeOption } from './siteDesignsApi'
import { UnitFinishFields } from './LookFields'
import { hasOutline, isWallType, MAX_RAIL_GAP_MM, MIN_RAIL_GAP_MM, RAIL_GAP_MESSAGE, railHeights } from './scene/geometry'
import { evenRows, FIRST_ROW_MM, MAX_ROWS, ROW_GAP_MM } from './props/props'
import { fromValues, unitFromValues, type Library, type SceneShop, type SceneUnit } from './scene/look'
import { copyUnit, duplicateUnit } from './duplicateUnit'
import { removeUnit } from './removeUnit'
import { wallNow } from './unitByCode'
import { WithShopPreview, WithUnitPreview } from './scene/UnitPreviewBox'
import { fillBlanks, newUnit, numeric, parseShelves, toNumber, type SiteDesignValues, type UnitValues } from './siteDesignSchema'
import styles from './SiteDesigns.module.css'
import { count } from '../../shared/lib/count'

/** Task F.8: Fill wall refuses units narrower than this (a 50 mm "unit" gave 88 units). */
const MIN_FILL_UNIT_MM = 300
/** Starting pillar width in Fill wall: the CMR sheet's 42 mm (can be changed in the dialog). */
const DEFAULT_PILLAR_MM = 42

interface UnitsPanelProps {
  form: UseFormReturn<SiteDesignValues>
  unitTypes: UnitTypeOption[]
  library: Library
  /** Warnings per unit from unitLayout: per wall per unit, and per free-standing unit. */
  warnings: { wall: string[][][]; free: string[][] }
  /** Task D.22: the unit whose box is open (wall -1 = free-standing); the page opens it when a unit is tapped on the plan. */
  editing: UnitRef | null
  onEditing: (unit: UnitRef | null) => void
  /** Task D.22: the wall last touched, highlighted on the plan. */
  onActiveWall: (wall: number) => void
  /** Task F.41: a unit's name tapped: it is the one the 3D buttons act on. */
  onPick: (unit: UnitRef) => void
  /** Task F.40: new walls were just drawn: start at the first wall, wherever the tab before was scrolled to. */
  fromTop: boolean
}

export type UnitRef = { wall: number; index: number }

/**
 * The Units tab of the shop design editor (task D.3, docs/06 §3 step 4): per wall, Fill wall and the units on it;
 * below, the free-standing units (counters, islands) with x, y and angle. Each unit opens in a dialog for all its sizes.
 */
export function UnitsPanel({ form, unitTypes, library, warnings, editing, onEditing, onActiveWall, onPick, fromTop }: UnitsPanelProps) {
  const walls = useWatch({ control: form.control, name: 'walls' }) ?? []
  const free = useFieldArray({ control: form.control, name: 'freeUnits', keyName: 'key' })
  const freeValues = useWatch({ control: form.control, name: 'freeUnits' }) ?? []
  const active = unitTypes.filter((t) => t.isActive)
  const freeEditing = editing?.wall === -1 ? editing.index : null
  const toast = useToast()
  const top = useRef<HTMLDivElement>(null)
  const [atTop] = useState(fromTop && editing === null) // a unit tapped on the plan brings its own wall into view
  useEffect(() => { if (atTop) top.current?.scrollIntoView?.({ block: 'start' }) }, [atTop])

  const usedCodes = () => [...form.getValues('walls').flatMap((w) => w.units.map((u) => u.code)), ...form.getValues('freeUnits').map((u) => u.code)]
  const addFree = (type: UnitTypeOption) => {
    // Task E.6: a drawer unit goes flush behind the last counter, facing the staff side. Task F.44: anything else goes beside
    // the last one of its type, so tapping again makes a row; else to the free spot nearest the middle of the shop.
    const now = form.getValues()
    const typeOf = (u: { unitTypeId?: unknown }) => unitTypes.find((t) => t.id === Number(u.unitTypeId))
    const last = (is: (t: UnitTypeOption | undefined) => boolean) => now.freeUnits.findLast((u) => is(typeOf(u)))
    const counter = isDrawerUnit(type) ? last(isCounter) : undefined
    const same = counter ? undefined : last((t) => t?.id === type.id)
    const back = counter && behind(numeric(counter), type.depthMm)
    const middle = centreOf(now.walls)
    const unit = newUnit(type, nextCode(codeLetter(type.name), usedCodes()), back ?? { xMm: middle.x, yMm: middle.y })
    const beside = same ? besideSpots(numeric(same)).slice(0, 2).map((p) => ({ ...p, rotationDegrees: numeric(same).rotationDegrees })) : []
    const shape = (u: SceneUnit) => ({ ...u, glass: typeOf(u)?.glass })
    const shop = fromValues({ ...now, freeUnits: [...now.freeUnits, unit] })
    const units = shop.freeUnits.map(shape)
    const spot = freeSpot(shop.walls, units.slice(0, -1), units.at(-1)!, back ? [back] : beside)
    if (!spot) {
      toast({ tone: 'info', title: `No room for a new ${type.name}`, description: 'Move or remove a unit, then try again.' })
      return
    }
    free.append({ ...unit, ...spot })
    setTimeout(() => onPick({ wall: -1, index: now.freeUnits.length })) // once it is in the design; the 3D buttons then act on it, not on the unit chosen before
  }

  const all = [...walls.flatMap((w) => w.units ?? []), ...freeValues]
  const letterOf = (u: UnitValues) => codeLetter(unitTypes.find((t) => t.id === Number(u.unitTypeId))?.name ?? 'U')

  if (walls.length === 0) return <p className={styles.meta}>Add the walls first; then fill them with units here.</p>

  return (
    <div ref={top} className={`${styles.unitsPanel} ${styles.unitsTop}`}>
      <p className={styles.meta}>
        {/* Task F.40: the next step, until it is taken. */}
        {all.length === 0 ? 'Next: tap Fill wall on a wall to line it with showcases.'
          : `Fill wall splits each free stretch of a wall into equal units with pillars between them. Then open any unit to change its name and sizes.${library.props.length > 0 && all.every((u) => !u.placements?.length) ? ' Next: open the Props tab and tap Fill empty levels.' : ''}`}
      </p>
      {walls.map((_, i) => (
        <WallUnits key={i} form={form} index={i} unitTypes={unitTypes} library={library} warnings={warnings.wall[i] ?? []} usedCodes={usedCodes}
          letterOf={letterOf} editing={editing?.wall === i ? editing.index : null} onEditing={(j) => onEditing(j === null ? null : { wall: i, index: j })}
          onActive={() => onActiveWall(i)} onPick={(j) => onPick({ wall: i, index: j })} />
      ))}

      <section className={styles.wall} aria-labelledby="free-units">
        <WorkspaceGroupHead className={styles.unitsHead}>
          <h3 id="free-units" className={styles.unitsTitle}>Free-standing</h3>
          <span className={styles.meta}>Counters and islands on the floor. Drag them on the plan or type the position (from the start of the first wall).</span>
        </WorkspaceGroupHead>
        {free.fields.length > 0 && (
          <ul className={styles.unitList}>
            {free.fields.map((row, j) => {
              const u = freeValues[j]
              const err = form.formState.errors.freeUnits?.[j]
              const name = u?.code || u?.name || `Unit ${j + 1}`
              return (
                <li key={row.key} className={styles.unitRow}>
                  <UnitSummary unit={u} unitTypes={unitTypes} onPick={() => onPick({ wall: -1, index: j })} />
                  <div className={styles.freeFields}>
                    <LengthField form={form} name={`freeUnits.${j}.xMm`} label="X" error={err?.xMm?.message} />
                    <LengthField form={form} name={`freeUnits.${j}.yMm`} label="Y" error={err?.yMm?.message} />
                    <Field label="Angle (°)" error={err?.rotationDegrees?.message}>
                      <NumberInput inputMode="numeric" {...form.register(`freeUnits.${j}.rotationDegrees`, { setValueAs: toNumber })} />
                    </Field>
                  </div>
                  <span className={styles.wallActions}>
                    <Button variant="ghost" size="sm" icon={<RotateCcw />} aria-label={`Turn ${name} ${TURN_STEP}° left`}
                      onClick={() => form.setValue(`freeUnits.${j}.rotationDegrees`, turn(Number(u?.rotationDegrees) || 0, -TURN_STEP), { shouldDirty: true })} />
                    <Button variant="ghost" size="sm" icon={<RotateCw />} aria-label={`Turn ${name} ${TURN_STEP}° right`}
                      onClick={() => form.setValue(`freeUnits.${j}.rotationDegrees`, turn(Number(u?.rotationDegrees) || 0, TURN_STEP), { shouldDirty: true })} />
                    <Button variant="ghost" size="sm" icon={<Pencil />} aria-label={`Edit ${name}`} onClick={() => onEditing({ wall: -1, index: j })} />
                    <Button variant="ghost" size="sm" icon={<CopyPlus />} aria-label={`Duplicate ${name}`} onClick={() => duplicateUnit(form, toast, unitTypes, library.props, { wall: -1, index: j })} />
                    <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name}`} onClick={() => removeUnit(form, toast, { wall: -1, index: j })} />
                  </span>
                  <UnitProblems warnings={warnings.free[j] ?? []} hasError={!!err} />
                </li>
              )
            })}
          </ul>
        )}
        <AddButtons types={freeTypes(active)} onAdd={addFree} label="Add free-standing" />
      </section>
      {freeEditing !== null && freeValues[freeEditing] && (
        <UnitDialog form={form} path={`freeUnits.${freeEditing}`} unitTypes={unitTypes} library={library} free onClose={() => onEditing(null)} />
      )}
    </div>
  )
}

/** One wall in the Units tab: Fill wall, its units in order, the left-over per free stretch and "Add unit". */
function WallUnits({ form, index: i, unitTypes, library, warnings, usedCodes, letterOf, editing, onEditing, onActive, onPick }: {
  form: UseFormReturn<SiteDesignValues>
  index: number
  unitTypes: UnitTypeOption[]
  library: Library
  warnings: string[][]
  usedCodes: () => (string | null | undefined)[]
  letterOf: (u: UnitValues) => string
  editing: number | null
  onEditing: (index: number | null) => void
  onActive: () => void
  onPick: (index: number) => void
}) {
  const units = useFieldArray({ control: form.control, name: `walls.${i}.units`, keyName: 'key' })
  const wall = useWatch({ control: form.control, name: `walls.${i}` })
  const active = unitTypes.filter((t) => t.isActive)
  const [addType, setAddType] = useState(() => String(active[0]?.id ?? ''))
  const [filling, setFilling] = useState(false)
  const [copying, setCopying] = useState(false)
  const toast = useToast()
  const section = useRef<HTMLElement>(null)
  const length = Number(wall?.lengthMm) || 0
  const openings = (wall?.openings ?? []).map((o) => ({ fromLeftMm: Number(o.fromLeftMm) || 0, widthMm: Number(o.widthMm) || 0, fromFloorMm: Number(o.fromFloorMm) || 0, heightMm: Number(o.heightMm) || null }))
  const values = (wall?.units ?? []).map(numeric)
  const wallName = wall?.name || `Wall ${i + 1}`
  const left = leftovers(length, openings, values)
  const allWalls = useWatch({ control: form.control, name: 'walls' }) ?? []
  const others = allWalls.flatMap((w, k) => (k !== i && (w.units?.length ?? 0) > 0 ? [{ index: k, name: w.name || `Wall ${k + 1}`, count: w.units.length }] : []))

  // Fill wall and Copy units replace the wall's units straight away; the toast's Undo puts the old ones back (UX task, 9 Dec 2026).
  const undoableReplace = () => {
    const was = { ...form.getValues(`walls.${i}`) }
    const before = was.units ?? []
    if (before.length === 0) return
    toast({
      tone: 'info',
      title: `${count(before.length, 'unit')} replaced on ${wallName}`,
      action: { label: 'Undo', onClick: () => {
        const at = wallNow(form, i, was) // task F.33: walls may have been moved or removed since
        if (at < 0) return toast({ tone: 'error', title: 'Units not put back', description: `${wallName} is gone.` })
        form.setValue(`walls.${at}.units`, before, { shouldDirty: true })
      } },
    })
  }

  // The units Fill wall puts on this wall, with new codes (the wall's own old codes may be used again).
  const filledUnits = (filled: Filled[]) => {
    const used = usedCodes().filter((c) => !(wall?.units ?? []).some((u) => u.code === c))
    return filled.map((f) => {
      const code = nextCode(codeLetter(f.type.name), used)
      used.push(code)
      return newUnit(f.type, code, { name: f.name, fromLeftMm: f.fromLeftMm, widthMm: f.widthMm, pillarAfterMm: f.pillarAfterMm })
    })
  }

  const add = (type: UnitTypeOption) => {
    setAddType(String(type.id))
    const last = values[values.length - 1]
    // An empty wall starts after the corner a unit on the next wall already fills, as Fill wall does.
    const [clearStart, clearEnd] = cornerClearance(shapeWalls(form.getValues('walls')), i, { widthMm: type.widthMm, depthMm: type.depthMm, heightMm: type.heightMm, fromFloorMm: type.fromFloorMm })
    const corners = [{ fromLeftMm: 0, widthMm: clearStart }, { fromLeftMm: length - clearEnd, widthMm: clearEnd }]
    const from = last ? last.fromLeftMm + last.widthMm + last.pillarAfterMm : (freeStretches(length, [...openings, ...corners])[0]?.start ?? 0)
    units.append(newUnit(type, nextCode(codeLetter(type.name), usedCodes()), { fromLeftMm: from }))
    setTimeout(() => onPick(values.length))
  }

  // A unit opened from the plan (task D.22): bring its wall into view behind the box.
  useEffect(() => {
    if (editing !== null) section.current?.scrollIntoView?.({ block: 'nearest' })
  }, [editing])

  // Width or pillar changed in the dialog: the rest of the row in that stretch moves along (rowAfterEdit), from where it stood
  // when the box opened. Task F.33: as soon as the size box is left, so the stick-out check sees the row moved, not an overlap.
  const moveRow = (before: UnitBefore) => {
    if (editing === null) return
    const all = form.getValues(`walls.${i}.units`)
    const asOpened = all.map((unit, k) => ({ ...numeric(unit), ...(k !== editing && before.row[k] !== undefined ? { fromLeftMm: before.row[k] } : {}) }))
    const u = asOpened[editing]!
    const stretch = freeStretches(length, openings).find((s) => u.fromLeftMm >= s.start && u.fromLeftMm < s.end)
    rowAfterEdit(asOpened, editing, before, stretch?.end ?? length).forEach((m, k) => {
      if (k !== editing && m.fromLeftMm !== Number(all[k]!.fromLeftMm)) form.setValue(`walls.${i}.units.${k}.fromLeftMm`, m.fromLeftMm, { shouldDirty: true })
    })
  }
  const closeEditor = (before: UnitBefore | null) => {
    if (before) moveRow(before)
    onEditing(null)
  }

  return (
    <section ref={section} className={styles.wall} aria-label={`Units on ${wallName}`} onFocusCapture={onActive} onPointerDownCapture={onActive}>
      <WorkspaceGroupHead className={styles.unitsHead}>
        <h3 className={styles.unitsTitle}>{wallName} <span className={styles.meta}>{mm(length)}</span></h3>
        <span className={styles.headActions}>
          <Button variant="secondary" size="sm" icon={<Copy />} onClick={() => setCopying(true)} disabled={length <= 0 || !others.length}>Copy units from</Button>
          <Button variant="secondary" size="sm" icon={<Rows3 />} onClick={() => setFilling(true)} disabled={length <= 0}>Fill wall</Button>
        </span>
      </WorkspaceGroupHead>
      {units.fields.length > 0 && (
        <ul className={styles.unitList}>
          {units.fields.map((row, j) => {
            const u = wall?.units?.[j]
            const name = u?.code || u?.name || `Unit ${j + 1}`
            return (
              <li key={row.key} className={styles.unitRow}>
                <UnitSummary unit={u} unitTypes={unitTypes} onPick={() => onPick(j)} detail={`from ${mm(Number(u?.fromLeftMm) || 0)} · pillar ${Number(u?.pillarAfterMm) || 0}`} />
                <span className={styles.wallActions}>
                  <Button variant="ghost" size="sm" icon={<Pencil />} aria-label={`Edit ${name}`} onClick={() => onEditing(j)} />
                  <Button variant="ghost" size="sm" icon={<CopyPlus />} aria-label={`Duplicate ${name}`} onClick={() => duplicateUnit(form, toast, unitTypes, library.props, { wall: i, index: j })} />
                  <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove ${name}`} onClick={() => removeUnit(form, toast, { wall: i, index: j })} />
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
      <AddButtons types={wallTypes(active)} onAdd={add} label={`Add to ${wallName}`} />
      {filling && (
        <FillDialog
          wallName={wallName}
          lengthMm={length}
          openings={openings}
          unitTypes={active}
          typeId={addType}
          existing={units.fields.length}
          clearance={(type, widthMm) => cornerClearance(shapeWalls(form.getValues('walls')), i, { widthMm, depthMm: type.depthMm, heightMm: type.heightMm, fromFloorMm: type.fromFloorMm })}
          onClose={() => setFilling(false)}
          preview={(filled) => {
            const all = form.getValues()
            return fromValues({ ...all, walls: all.walls.map((w, k) => (k === i ? { ...w, units: filledUnits(filled) } : w)) })
          }}
          library={library}
          allTypes={unitTypes}
          onFill={(filled) => {
            undoableReplace()
            units.replace(filledUnits(filled))
            setFilling(false)
          }}
        />
      )}
      {copying && (
        <CopyDialog
          wallName={wallName}
          existing={units.fields.length}
          sources={others}
          plan={(k) => {
            const all = form.getValues('walls')
            const shaped = shapeWalls(all)
            return copyOnto(length, openings, all[k]!.units, (u) => {
              const n = numeric(u)
              return cornerClearance(shaped, i, { widthMm: n.widthMm, depthMm: n.depthMm, heightMm: n.heightMm, fromFloorMm: n.fromFloorMm })
            })
          }}
          onClose={() => setCopying(false)}
          onCopy={(fit) => {
            undoableReplace()
            const used = usedCodes().filter((c) => !(wall?.units ?? []).some((u) => u.code === c))
            units.replace(fit.map((u) => {
              const code = nextCode(letterOf(u), used)
              used.push(code)
              return copyUnit(u, code, {})
            }))
            setCopying(false)
          }}
        />
      )}
      {editing !== null && wall?.units?.[editing] && (
        <UnitDialog form={form} path={`walls.${i}.units.${editing}`} unitTypes={unitTypes} library={library} onResized={moveRow} onClose={closeEditor} />
      )}
    </section>
  )
}

/** Fill wall: unit type, name, width and pillar, with a live count and left-over; replacing units can be undone from the toast. */
type Filled = { type: UnitTypeOption; name: string; fromLeftMm: number; widthMm: number; pillarAfterMm: number }

function FillDialog({ wallName, lengthMm, openings, unitTypes, typeId: picked, existing, clearance, preview, library, allTypes, onClose, onFill }: {
  wallName: string
  lengthMm: number
  openings: { fromLeftMm: number; widthMm: number }[]
  unitTypes: UnitTypeOption[]
  /** The type picked beside the wall (Add unit); the dialog starts with it (live walk-through, 1 Dec 2026). */
  typeId: string
  existing: number
  /** Task D.19: mm to keep free at each corner, where units on the next wall would overlap. */
  clearance: (type: UnitTypeOption, widthMm: number) => [number, number]
  /** Task F.7: the shop as it would be with these units, for the live 3D picture (nothing changes until Fill wall). */
  preview: (filled: Filled[]) => SceneShop
  library: Library
  /** Every unit type, switched off ones too: units already in the design may use them. */
  allTypes: UnitTypeOption[]
  onClose: () => void
  onFill: (filled: Filled[]) => void
}) {
  const lengthUnit = useLengthUnit()
  // Task E.4 wall presets find their unit type by name (the defaults are Wall showcase, Niche, Tower); the boxes stay changeable.
  const byName = (re: RegExp) => unitTypes.find((t) => re.test(t.name))
  const showcase = byName(/(shelf|wall) showcase/i) ?? byName(/showcase/i) ?? byName(/wall/i) // task E.6: not the Dikko board
  const niche = byName(/niche/i)
  const firstTower = byName(/tower/i) ?? unitTypes.find((t) => t.glass === 'AllRound')
  const first = unitTypes.find((t) => String(t.id) === picked) ?? showcase ?? unitTypes[0]
  const [typeId, setTypeId] = useState(String(first?.id ?? ''))
  const type = unitTypes.find((t) => String(t.id) === typeId)
  const [name, setName] = useState(first?.name ?? '')
  const [width, setWidth] = useState<number | null>(first?.widthMm ?? null)
  const [pillar, setPillar] = useState<number | null>(DEFAULT_PILLAR_MM)
  const [towers, setTowers] = useState(false)
  const [towerId, setTowerId] = useState(String(firstTower?.id ?? unitTypes[0]?.id ?? ''))
  const towerType = unitTypes.find((t) => String(t.id) === towerId)
  const pick = (t: UnitTypeOption) => {
    setTypeId(String(t.id))
    setWidth(t.widthMm)
    setName(t.name)
  }
  const preset = (t: UnitTypeOption | undefined, withTowers: boolean) => {
    if (t) pick(t)
    setTowers(withTowers)
  }
  const tooNarrow = !!width && width < MIN_FILL_UNIT_MM
  const sizesOk = !!width && !tooNarrow && pillar !== null && pillar >= 0
  // With corner towers the corners to keep free are the towers'; else the filled units'.
  const [clearStart, clearEnd] = towers ? (towerType ? clearance(towerType, towerType.widthMm) : [0, 0]) : type && width && width > 0 ? clearance(type, width) : [0, 0]
  // The corners to keep free are filled around like openings; the left-over still counts them (they are real free wall).
  const corners = [{ fromLeftMm: 0, widthMm: clearStart }, { fromLeftMm: lengthMm - clearEnd, widthMm: clearEnd }].filter((c) => c.widthMm > 0)
  const filled = !sizesOk || !type ? []
    : towers ? (towerType ? fillWithTowers(lengthMm, openings, width, pillar, towerType.widthMm, [clearStart, clearEnd]) : [])
    : fillWall(lengthMm, [...openings, ...corners], width, pillar).map((f) => ({ ...f, tower: false }))
  const left = leftovers(lengthMm, openings, filled)
  const towerCount = filled.filter((f) => f.tower).length
  const ready = !!type && name.trim().length > 0 && filled.length > 0
  const units: Filled[] = !type ? [] : filled.map((f) => ({
    type: f.tower ? towerType! : type, name: f.tower ? towerType!.name : name.trim(), fromLeftMm: f.fromLeftMm, widthMm: f.widthMm, pillarAfterMm: f.pillarAfterMm,
  }))
  const submit = () => ready && onFill(units)

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title={`Fill ${wallName}`}
      onSubmit={submit}
      description={`${mm(lengthMm)} long. Each free stretch between openings is filled on its own, with a pillar between units.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!ready}>
            Fill wall
          </Button>
        </>
      }
    >
      <WithShopPreview shop={preview(units)} library={library} unitTypes={allTypes}>
      <div className={styles.readySizes} role="group" aria-label="Quick fill">
        <Button size="sm" variant="secondary" onClick={() => preset(showcase, false)} disabled={!showcase}>Full showcase wall</Button>
        <Button size="sm" variant="secondary" onClick={() => preset(niche, false)} disabled={!niche}>Niche run</Button>
        <Button size="sm" variant="secondary" onClick={() => preset(showcase, true)} disabled={!showcase || !firstTower}>Showcases with corner towers</Button>
      </div>
      <div className={styles.formGrid}>
        <Field label="Unit type">
          <Select value={typeId} onChange={(e) => {
            const t = unitTypes.find((x) => String(x.id) === e.target.value)
            if (t) pick(t)
          }}>
            {unitTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Name" hint="For example Vessels. Change single units later.">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={`Unit width (${lengthUnit})`} error={tooNarrow ? `A unit must be at least ${mm(MIN_FILL_UNIT_MM)} wide.` : undefined}>
          <LengthInput unit={lengthUnit} valueMm={width} onChangeMm={setWidth} />
        </Field>
        <Field label={`Pillar between units (${lengthUnit})`}>
          <LengthInput unit={lengthUnit} valueMm={pillar} onChangeMm={setPillar} />
        </Field>
        <Checkbox className={styles.full} label="A tower in each corner" checked={towers} onChange={(e) => setTowers(e.target.checked)} />
        {towers && (
          <Field label="Tower type">
            <Select value={towerId} onChange={(e) => setTowerId(e.target.value)}>
              {unitTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
        )}
      </div>
      <p className={styles.fillResult} role="status">
        {filled.length > 0
          ? `${count(filled.length, 'unit')}${towerCount ? ` (${count(towerCount, 'tower')})` : ''} · ${left.map((l) => `${mm(l.mm)} left over`).join(', ')}${existing > 0 ? ` · replaces the ${count(existing, 'unit')} now on the wall (Undo in the message after)` : ''}`
          : tooNarrow ? 'Make the units wider.' : 'No unit fits. Check the width.'}
      </p>
      </WithShopPreview>
    </Dialog>
  )
}

/** Task D.22: Copy units from another wall: pick the wall, see what fits; replacing this wall's units can be undone from the toast. */
function CopyDialog({ wallName, existing, sources, plan, onClose, onCopy }: {
  wallName: string
  existing: number
  sources: { index: number; name: string; count: number }[]
  plan: (wall: number) => { fit: UnitValues[]; out: UnitValues[] }
  onClose: () => void
  onCopy: (fit: UnitValues[]) => void
}) {
  const [source, setSource] = useState(String(sources[0]?.index ?? ''))
  const { fit, out } = source === '' ? { fit: [], out: [] } : plan(Number(source))

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Copy units onto ${wallName}`}
      onSubmit={() => fit.length > 0 && onCopy(fit)}
      description="Same sizes, finishes, lights and props, at the same distance from the wall's left end. The copies get new codes."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={fit.length === 0}>Copy units</Button>
        </>
      }
    >
      <Field label="Copy from">
        <Select value={source} onChange={(e) => setSource(e.target.value)}>
          {sources.map((s) => <option key={s.index} value={s.index}>{s.name} ({count(s.count, 'unit')})</option>)}
        </Select>
      </Field>
      <p className={styles.fillResult} role="status">
        {fit.length > 0 ? `${count(fit.length, 'unit')} ${fit.length === 1 ? 'fits' : 'fit'}.` : 'No unit fits on this wall.'}
        {existing > 0 && ` ${fit.length === 1 ? 'It replaces' : 'They replace'} the ${count(existing, 'unit')} on ${wallName} (Undo in the message after).`}
        {out.length > 0 && ` Left out (past the end, over an opening or in a corner): ${out.map((u) => u.code || u.name).join(', ')}.`}
      </p>
    </Dialog>
  )
}

/** All of a unit's fields, edited straight in the form; Done closes it (the form is saved with the design). */
function UnitDialog({ form, path, unitTypes, library, free = false, onResized, onClose }: {
  form: UseFormReturn<SiteDesignValues>
  path: `walls.${number}.units.${number}` | `freeUnits.${number}`
  unitTypes: UnitTypeOption[]
  library: Library
  free?: boolean
  /** A box here was left with a new value (wall units). */
  onResized?: (before: UnitBefore) => void
  onClose: (before: UnitBefore | null) => void
}) {
  const p = path as `freeUnits.${number}`
  const [before] = useState(() => {
    const u = numeric(form.getValues(p))
    return free ? null : { from: u.fromLeftMm, end: u.fromLeftMm + u.widthMm, pillar: u.pillarAfterMm, row: form.getValues(`walls.${Number(path.split('.')[1])}.units`).map((x) => Number(x.fromLeftMm) || 0) }
  })
  // "change" as the browser means it (the box is left), which comes just before the stick-out check that waits for the same event.
  const resized = useEffectEvent(() => { if (before && Number(form.getValues(p).widthMm) > 0) onResized?.(before) })
  useEffect(() => {
    const left = () => resized()
    document.addEventListener('change', left, true)
    return () => document.removeEventListener('change', left, true)
  }, [])
  const unit = useWatch({ control: form.control, name: p })
  // Task F.8: say at once when the rail gap is impossible (the 3D just drew no rails), not only on Save.
  const railGap = Number(unit?.railGapMm)
  const railWarning = railGap > 0 && (railGap < MIN_RAIL_GAP_MM || railGap > MAX_RAIL_GAP_MM) ? RAIL_GAP_MESSAGE : undefined
  const themeId = useWatch({ control: form.control, name: 'themeId' })
  const errors = (path.startsWith('walls')
    ? form.formState.errors.walls?.[Number(path.split('.')[1])]?.units?.[Number(path.split('.')[3])]
    : form.formState.errors.freeUnits?.[Number(path.split('.')[1])]) as Partial<Record<keyof UnitValues, { message?: string }>> | undefined
  const num = { setValueAs: toNumber }
  const lengthUnit = useLengthUnit()
  const typeId = Number(unit?.unitTypeId)
  const glass = unitTypes.find((t) => t.id === typeId)?.glass ?? 'Front'
  const wallType = isWallType(glass)
  // Task D.16: a free-standing counter picks its outline seen from above; a round one is as deep as it is wide.
  const outline = free && hasOutline(unit ?? {}, glass)
  const round = outline && unit?.topShape === 'Circle'
  const ell = outline && unit?.topShape === 'LShape' // task D.17: width and depth are the arms' lengths
  const choices = shapeChoices(!wallType)
  useEffect(() => {
    if (unit && !choices.some(([s]) => s === unit.topShape)) form.setValue(`${p}.topShape`, 'Flat', { shouldDirty: true })
    if (round && Number(unit?.depthMm) !== Number(unit?.widthMm)) form.setValue(`${p}.depthMm`, unit!.widthMm, { shouldDirty: true })
  })
  // Task F.5: name and width up front; the rest is the type's and waits under More options (opened when a box there is wrong).
  const hiddenError = Object.keys(errors ?? {}).some((k) => k !== 'name' && k !== 'widthMm')
  const [more, setMore] = useState(false)
  const type = unitTypes.find((t) => t.id === typeId)
  const shown = unit && fillBlanks(unit, type) // the 3D shows the type's size while a box is empty
  const close = () => {
    form.setValue(p, fillBlanks(form.getValues(p), type), { shouldDirty: true })
    onClose(before)
  }

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && close()}
      title={`Unit ${unit?.code || unit?.name || ''}`.trim()}
      description={`Sizes in ${lengthUnit}. Shelf heights are measured from the top of the base.`}
      onSubmit={close}
      footer={<Button type="submit" variant="primary">Done</Button>}
    >
      <WithUnitPreview
        unit={free ? { ...unitFromValues(shown), fromFloorMm: null } : unitFromValues(shown)} // as fromValues: only wall units hang
        glass={unitTypes.find((t) => t.id === typeId)?.glass ?? 'Front'}
        library={library}
        themeId={themeId ? Number(themeId) : null}
      >
        <div className={styles.unitGrid}>
          <Field label="Name" required error={errors?.name?.message}>
            <Input {...form.register(`${p}.name`)} />
          </Field>
          <LengthField form={form} name={`${p}.widthMm`} label={round ? 'Diameter' : ell ? 'Arm 1 length' : 'Width'} hint={ell ? 'Along the front' : undefined} error={errors?.widthMm?.message} />
        </div>
        <details className={styles.moreOptions} open={more || hiddenError} onToggle={(e) => setMore(e.currentTarget.open)}>
          <summary><ChevronDown className={styles.moreIcon} aria-hidden />More options</summary>
          <p className={styles.moreHint}>Filled from the unit type. Leave a box empty to use the type's size.</p>
        <div className={styles.unitGrid}>
          <Field label="Code" hint="Optional" error={errors?.code?.message}>
            <Input {...form.register(`${p}.code`)} />
          </Field>
          <Field label="Unit type" error={errors?.unitTypeId?.message}>
            <Select {...form.register(`${p}.unitTypeId`, { setValueAs: Number })}>
              {unitTypes.filter((t) => t.isActive || t.id === typeId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          <LengthField form={form} name={`${p}.heightMm`} label="Height" error={errors?.heightMm?.message} />
          {!round && <LengthField form={form} name={`${p}.depthMm`} label={ell ? 'Arm 2 length' : 'Depth'} hint={ell ? 'Front to back' : undefined} error={errors?.depthMm?.message} />}
          <LengthField form={form} name={`${p}.baseHeightMm`} label="Base height" error={errors?.baseHeightMm?.message} />
          <LengthField form={form} name={`${p}.glassHeightMm`} label="Glass height" hint="0 = no glass" error={errors?.glassHeightMm?.message} />
          {wallType && !!unit && railHeights(unitFromValues(unit), glass).length > 0
            ? <RowFields form={form} path={p} error={errors?.shelfHeights?.message} />
            : <ShelfField form={form} name={`${p}.shelfHeights`} error={errors?.shelfHeights?.message} />}
          {(wallType || free) && (
            <Field label="Shape" hint={wallType ? 'Shapes get a trim in the pillar colour' : 'Seen from above'} error={errors?.topShape?.message}>
              <Select {...form.register(`${p}.topShape`)}>
                {choices.map(([s, name]) => <option key={s} value={s}>{name}</option>)}
              </Select>
            </Field>
          )}
          {ell && (
            <ArmFields
              side={form.register(`${p}.cornerSide`)}
              sideError={errors?.cornerSide?.message}
              arm1={<LengthField form={form} name={`${p}.arm1DepthMm`} label="Arm 1 depth" hint="Front to back" error={errors?.arm1DepthMm?.message} />}
              arm2={<LengthField form={form} name={`${p}.arm2DepthMm`} label="Arm 2 depth" hint="Side to side" error={errors?.arm2DepthMm?.message} />}
            />
          )}
          {!free && (
            <>
              <LengthField form={form} name={`${p}.fromLeftMm`} label="From left" hint="From the wall's left end" error={errors?.fromLeftMm?.message} />
              <LengthField form={form} name={`${p}.pillarAfterMm`} label="Pillar after" hint="0 = none" error={errors?.pillarAfterMm?.message} />
              {/* Task D.11: a unit hung on the wall, nothing under it (rows of boxes, niches above a counter). */}
              <Checkbox label="On the wall (hangs, nothing under it)" {...form.register(`${p}.onWall`)} />
              {unit?.onWall && (
                <LengthField form={form} name={`${p}.fromFloorMm`} label="From floor" hint="Height of the unit's bottom" error={errors?.fromFloorMm?.message} />
              )}
            </>
          )}
          <Field label="Boards" hint="0 = none" error={errors?.boardCount?.message ?? errors?.bases?.message}>
            <NumberInput inputMode="numeric" {...form.register(`${p}.boardCount`, num)} />
          </Field>
          {Number(unit?.boardCount) > 0 && (
            <>
              <LengthField form={form} name={`${p}.boardLengthMm`} label="Board length" error={errors?.boardLengthMm?.message} />
              <LengthField form={form} name={`${p}.boardWidthMm`} label="Board width" error={errors?.boardWidthMm?.message} />
            </>
          )}
          <FittingFields
            drawers={outline ? null : form.register(`${p}.drawerCount`, num)}
            drawerError={errors?.drawerCount?.message}
            mirror={wallType ? form.register(`${p}.mirrorBack`) : null}
            lit={form.register(`${p}.litShelves`)}
            spotlight={wallType ? form.register(`${p}.topSpotlight`) : null}
          />
          {wallType && unit?.topShape !== 'Hexagon' && (
            <FaceFields
              rails={<LengthField form={form} name={`${p}.railGapMm`} label="Dikko rails every" hint="0 = no rails" error={errors?.railGapMm?.message ?? railWarning} />}
              across={form.register(`${p}.nichesAcross`, num)}
              down={form.register(`${p}.nichesDown`, num)}
              error={errors?.nichesAcross?.message ?? errors?.nichesDown?.message}
              flat={(unit?.topShape ?? 'Flat') === 'Flat'}
            />
          )}
          {!(unit?.topShape === 'Hexagon' && wallType) && !outline && (
            <DeckFields
              style={form.register(`${p}.deckStyle`)}
              styleError={errors?.deckStyle?.message ?? errors?.bases?.message}
              steps={form.register(`${p}.deckSteps`, num)}
              stepsError={errors?.deckSteps?.message}
              deck={unit?.deckStyle}
              rise={<LengthField form={form} name={`${p}.deckRiseMm`} label="Back raised by" hint="How much higher the back is" error={errors?.deckRiseMm?.message} />}
            />
          )}
        </div>
        </details>
        <UnitFinishFields form={form} path={path} library={library} />
      </WithUnitPreview>
    </Dialog>
  )
}

/** Code, name, type, width (and a detail line) for a unit row. */
function UnitSummary({ unit, unitTypes, detail, onPick }: { unit: UnitValues | undefined; unitTypes: UnitTypeOption[]; detail?: string; onPick: () => void }) {
  const type = unitTypes.find((t) => t.id === Number(unit?.unitTypeId))
  return (
    <span className={styles.unitSummary}>
      <button type="button" className={styles.itemHead} title="Choose it in 3D" onClick={({ currentTarget }) => {
        onPick()
        // On a phone the picture grows for the unit's buttons: keep the row clear of it.
        requestAnimationFrame(() => currentTarget.closest('li')?.scrollIntoView?.({ block: 'nearest' }))
      }}>
        <span className={styles.swatch} style={{ background: type?.planColour }} aria-hidden="true" />
        <span>
          <strong>{unit?.code ? `${unit.code} · ` : ''}{unit?.name}</strong>
          <span className={styles.meta}>
            {' '}{type && type.name !== unit?.name ? `${type.name} · ` : ''}{mm(Number(unit?.widthMm) || 0)}{Number(unit?.boardCount) > 0 ? ` · ${unit!.boardCount} boards ${unit!.boardLengthMm} × ${unit!.boardWidthMm}` : ''}
            {detail ? ` · ${detail}` : ''}
          </span>
        </span>
      </button>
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

/**
 * Task E.6: one tap adds a unit: a big button per switched-on type that fits here (Mostrar's main types; switched-off types
 * stay hidden, old designs still draw them).
 */
function AddButtons({ types, onAdd, label }: { types: UnitTypeOption[]; onAdd: (type: UnitTypeOption) => void; label: string }) {
  return (
    <div className={styles.addUnit} role="group" aria-label={label}>
      {types.map((t) => (
        <Button key={t.id} variant="secondary" icon={<Plus />} onClick={() => onAdd(t)}>{t.name}</Button>
      ))}
    </div>
  )
}

/** Task D.19: the walls with their units in mm, for the corner check of Fill wall. */
const shapeWalls = (walls: SiteDesignValues['walls']) =>
  walls.map((w) => ({
    lengthMm: Number(w.lengthMm) || 0,
    cornerDegrees: Number(w.cornerDegrees) || 90,
    openings: [],
    units: (w.units ?? []).map(numeric), // as the overlap warnings read them
  }))

/** Roughly the middle of the room: the average of the wall corners, in whole 10 mm. */
function centreOf(walls: SiteDesignValues['walls']) {
  const points = tracePlan(walls.map((w) => ({ lengthMm: Number(w.lengthMm) || 0, cornerDegrees: Number(w.cornerDegrees) || 90 }))).points.slice(1)
  return { x: snap(points.reduce((s, p) => s + p.x, 0) / points.length), y: snap(points.reduce((s, p) => s + p.y, 0) / points.length) }
}

/**
 * Task E.7: a Dikko board's rows of props on the rails (stored as its shelf heights, mm above the deck): typed one by one, or
 * as how many rows, the first one's height and the gap between them (changing one moves the rows at once).
 */
function RowFields({ form, path, error }: { form: UseFormReturn<SiteDesignValues>; path: `freeUnits.${number}`; error?: string }) {
  const unit = useLengthUnit()
  const h = parseShelves(useWatch({ control: form.control, name: `${path}.shelfHeights` }) ?? '') ?? []
  const [count, first, gap] = [h.length, h[0] ?? FIRST_ROW_MM, h.length > 1 ? h[1]! - h[0]! : ROW_GAP_MM]
  const set = (n: number, f: number, g: number) =>
    form.setValue(`${path}.shelfHeights`, evenRows(n, f, g).join(', '), { shouldDirty: true, shouldValidate: true })
  return (
    <>
      <Field label="Rows" hint="Props hang on the rails">
        <Select value={count} onChange={(e) => set(Number(e.target.value), first, gap)}>
          {Array.from({ length: MAX_ROWS + 1 }, (_, n) => <option key={n} value={n}>{n === 0 ? 'None' : n}</option>)}
        </Select>
      </Field>
      {count > 0 && (
        <>
          <Field label={`First row at (${unit})`} hint="Above the deck">
            <LengthInput unit={unit} valueMm={first} onChangeMm={(mm) => mm !== null && set(count, mm, gap)} />
          </Field>
          {count > 1 && (
            <Field label={`Gap between rows (${unit})`}>
              <LengthInput unit={unit} valueMm={gap} onChangeMm={(mm) => mm !== null && mm > 0 && set(count, first, mm)} />
            </Field>
          )}
        </>
      )}
      <ShelfField form={form} name={`${path}.shelfHeights`} label="Row heights" error={error} />
    </>
  )
}
