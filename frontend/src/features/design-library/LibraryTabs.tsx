import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { Eye, Plus, Trash2 } from 'lucide-react'
import { LengthField, LengthUnitSelect, ShelfField } from '../../shared/length/LengthField'
import { formatSize, mmToUnit, useLengthUnit } from '../../shared/length/lengthUnit'
import { BASE_SHAPE_NAMES, BASE_SHAPES, DEFAULT_STEP_MM } from '../site-designer/scene/bases'
import { PAD_NAMES, PAD_TYPES, padText } from '../site-designer/scene/trays'
import { Button, Checkbox, ChoiceChips, DataTable, Dialog, Field, Input, MoneyInput, NumberInput, Select, State, useToast, type Column } from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import { HsnField, LibraryCard, SaveDialog, StatusBadge, Swatch } from './LibraryParts'
import { useLibraryRights } from './libraryRights'
import { shapeChoices, shapeName } from '../site-designer/siteDesignsApi'
import { WithUnitPreview } from '../site-designer/scene/UnitPreviewBox'
import { ArmFields, DeckFields, FaceFields, FittingFields } from '../site-designer/FittingFields'
import { DEFAULT_ARM_MM, DEFAULT_DECK_RISE_MM, DEFAULT_DECK_STEPS, hasOutline, isWallType } from '../site-designer/scene/geometry'
import { unitFromType, type Library } from '../site-designer/scene/look'
import {
  deleteBaseType, deleteCharge, deleteTrayType, saveTrayType, type TrayType, deleteUnitType, GLASS_LABELS, LIBRARY_KEY, parseShelves, saveBaseType, saveCharge, saveUnitType, saveWalk, type BaseType, type DesignLibrary, type ExtraCharge, type GlassStyle, type UnitType,
} from './designLibraryApi'
import { baseTypeSchema, chargeSchema, trayTypeSchema, unitTypeSchema, walkSchema, type BaseTypeValues, type ChargeValues, type TrayTypeValues, type UnitTypeValues, type WalkValues } from './designSchema'
import styles from './DesignLibrary.module.css'

// ----- Unit types -----

export function UnitTypesTab({ library }: { library: DesignLibrary | undefined }) {
  const unit = useLengthUnit()
  const { canCreate, canEdit, canDelete } = useLibraryRights()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [editing, setEditing] = useState<UnitType | 'new' | null>(null)
  const [deleting, setDeleting] = useState<UnitType | null>(null)
  const [viewing, setViewing] = useState<UnitType | null>(null)

  const columns: Column<UnitType>[] = [
    {
      id: 'name',
      header: 'Unit type',
      primary: true,
      cell: (u) => (
        <span className={styles.named}>
          <Swatch hex={u.planColour} />
          {canEdit ? <button type="button" className={styles.linkButton} onClick={() => setEditing(u)}>{u.name}</button> : u.name}
        </span>
      ),
    },
    { id: 'size', header: `W × H × D (${unit})`, mono: true, value: (u) => [u.widthMm, u.heightMm, u.depthMm].map((x) => mmToUnit(x, unit)).join(' × ') },
    { id: 'base', header: `Base / glass (${unit})`, mono: true, value: (u) => `${mmToUnit(u.baseHeightMm, unit)} / ${mmToUnit(u.glassHeightMm, unit)}` },
    { id: 'glass', header: 'Glass', value: (u) => GLASS_LABELS[u.glass] },
    { id: 'shelves', header: `Shelves (${unit})`, mono: true, value: (u) => (u.shelfHeights.length ? u.shelfHeights.map((x) => mmToUnit(x, unit)).join(', ') : 'None') },
    { id: 'status', header: 'Status', cell: (u) => <StatusBadge active={u.isActive} /> },
    {
      id: 'actions',
      header: 'Actions',
      align: 'end',
      cell: (u) => (
        <>
          <Button size="sm" variant="ghost" iconOnly icon={<Eye />} aria-label={`View ${u.name}`} onClick={() => setViewing(u)} />
          {canDelete && <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${u.name}`} onClick={() => setDeleting(u)} />}
        </>
      ),
    },
  ]

  return (
    <LibraryCard
      title="Unit types"
      description="Wall showcases, niches, counters… with the starting sizes a new unit gets. Each unit in a design can still be changed. The starting sizes are a first guess from the CMR sheets: check them."
      action={canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add unit type</Button>}
    >
      <DataTable caption="Unit types" columns={columns} data={library?.unitTypes ?? []} getRowId={(u) => String(u.id)} loading={!library} empty={<State title="No unit types yet" description={canCreate ? 'Use Add unit type to make the first one.' : undefined} />} />
      {editing && library && <UnitTypeDialog unit={editing === 'new' ? null : editing} library={library} propTypes={library.options.propTypes} onClose={() => setEditing(null)} />}
      {viewing && library && (
        <Dialog
          open
          onOpenChange={(open) => !open && setViewing(null)}
          title={viewing.name}
          description={`${GLASS_LABELS[viewing.glass]} glass · ${shapeName(viewing.shape, !isWallType(viewing.glass))} · ${[viewing.widthMm, viewing.heightMm, viewing.depthMm].map((x) => mmToUnit(x, unit)).join(' × ')} ${unit} (W × H × D)`}
        >
          <WithUnitPreview unit={unitFromType(typeValues(viewing))} glass={viewing.glass} library={library} />
        </Dialog>
      )}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="Designs made later can no longer use this unit type."
          action="Delete unit type"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteUnitType(deleting.id)
            await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
            toast({ tone: 'success', title: `${deleting.name} deleted` })
          }}
        />
      )}
    </LibraryCard>
  )
}

/** A saved unit type as its box values (the preview reads the same shape in both). */
const typeValues = (u: UnitType) => ({
  ...u,
  widthMm: String(u.widthMm), heightMm: String(u.heightMm), depthMm: String(u.depthMm), baseHeightMm: String(u.baseHeightMm), glassHeightMm: String(u.glassHeightMm),
  shelfHeights: u.shelfHeights.join(', '), onWall: u.fromFloorMm != null, fromFloorMm: String(u.fromFloorMm ?? ''), deckRiseMm: String(u.deckRiseMm),
  arm1DepthMm: String(u.arm1DepthMm), arm2DepthMm: String(u.arm2DepthMm), railGapMm: String(u.railGapMm ?? 0),
})

function UnitTypeDialog({ unit, library, propTypes, onClose }: { unit: UnitType | null; library: Library; propTypes: DesignLibrary['options']['propTypes']; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const text = (n: number | undefined, fallback: string) => (n === undefined ? fallback : String(n))
  const form = useForm<UnitTypeValues>({
    resolver: zodResolver(unitTypeSchema),
    defaultValues: {
      name: unit?.name ?? '',
      widthMm: text(unit?.widthMm, '1000'),
      heightMm: text(unit?.heightMm, '2000'),
      depthMm: text(unit?.depthMm, '600'),
      baseHeightMm: text(unit?.baseHeightMm, '0'),
      glassHeightMm: text(unit?.glassHeightMm, '0'),
      shelfHeights: unit?.shelfHeights.join(', ') ?? '',
      planColour: unit?.planColour ?? '#9A9A9A',
      glass: unit?.glass ?? 'Front',
      shape: unit?.shape ?? 'Flat',
      onWall: unit?.fromFloorMm != null,
      fromFloorMm: unit?.fromFloorMm != null ? String(unit.fromFloorMm) : '',
      mirrorBack: unit?.mirrorBack ?? false,
      litShelves: unit?.litShelves ?? false,
      topSpotlight: unit?.topSpotlight ?? false,
      fillPropTypeId: unit?.fillPropTypeId != null ? String(unit.fillPropTypeId) : '',
      drawerCount: unit?.drawerCount ?? 0,
      deckStyle: unit?.deckStyle ?? 'Flat',
      deckSteps: unit?.deckSteps ?? DEFAULT_DECK_STEPS,
      deckRiseMm: String(unit?.deckRiseMm ?? DEFAULT_DECK_RISE_MM),
      arm1DepthMm: String(unit?.arm1DepthMm ?? DEFAULT_ARM_MM),
      arm2DepthMm: String(unit?.arm2DepthMm ?? DEFAULT_ARM_MM),
      cornerSide: unit?.cornerSide ?? 'Left',
      railGapMm: String(unit?.railGapMm ?? 0),
      nichesAcross: unit?.nichesAcross ?? 1,
      nichesDown: unit?.nichesDown ?? 1,
      isActive: unit?.isActive ?? true,
    },
  })
  const e = form.formState.errors
  const colour = useWatch({ control: form.control, name: 'planColour' })
  const onWall = useWatch({ control: form.control, name: 'onWall' })
  const values = useWatch({ control: form.control }) as UnitTypeValues
  // Task D.16: a counter type starts with an outline seen from above (used when the unit is free-standing); round = as deep as wide.
  const choices = shapeChoices(!isWallType(values.glass))
  const outline = hasOutline({ topShape: values.shape }, values.glass)
  const round = outline && values.shape === 'Circle'
  const ell = outline && values.shape === 'LShape' // task D.17: width and depth are the arms' lengths
  useEffect(() => {
    if (!choices.some(([s]) => s === values.shape)) form.setValue('shape', 'Flat', { shouldDirty: true })
    if (round && Number(values.depthMm) !== Number(values.widthMm)) form.setValue('depthMm', values.widthMm, { shouldDirty: true })
  })

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveUnitType(unit?.id ?? null, {
        name: v.name.trim(),
        widthMm: Number(v.widthMm),
        heightMm: Number(v.heightMm),
        depthMm: Number(v.depthMm),
        baseHeightMm: Number(v.baseHeightMm),
        glassHeightMm: Number(v.glassHeightMm),
        shelfHeights: parseShelves(v.shelfHeights) ?? [],
        planColour: v.planColour.toUpperCase(),
        glass: v.glass,
        shape: v.shape,
        fromFloorMm: v.onWall ? Number(v.fromFloorMm) : null,
        mirrorBack: isWallType(v.glass) && v.mirrorBack,
        litShelves: v.litShelves,
        topSpotlight: isWallType(v.glass) && v.topSpotlight,
        drawerCount: v.drawerCount,
        deckStyle: v.shape === 'Hexagon' && isWallType(v.glass) ? 'Flat' : v.deckStyle,
        deckSteps: v.deckSteps,
        deckRiseMm: Number(v.deckRiseMm),
        arm1DepthMm: Number(v.arm1DepthMm),
        arm2DepthMm: Number(v.arm2DepthMm),
        cornerSide: v.cornerSide,
        railGapMm: isWallType(v.glass) ? Number(v.railGapMm) : 0,
        nichesAcross: isWallType(v.glass) ? v.nichesAcross : 1,
        nichesDown: isWallType(v.glass) ? v.nichesDown : 1,
        fillPropTypeId: v.fillPropTypeId ? Number(v.fillPropTypeId) : null,
        isActive: v.isActive,
        version: unit?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      toast({ tone: 'success', title: unit ? 'Saved' : 'Unit type added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'unit type')
      for (const [key, msg] of Object.entries(fields)) form.setError(key as keyof UnitTypeValues, { message: msg })
      setProblem(message)
    }
  })

  return (
    <SaveDialog title={unit ? `Edit ${unit.name}` : 'Add unit type'} busy={form.formState.isSubmitting} problem={problem} onSave={() => void submit()} onClose={onClose} wide>
      <WithUnitPreview unit={unitFromType(values)} glass={values.glass} library={library}>
        <Field label="Name" required error={e.name?.message}>
          <Input autoFocus maxLength={60} placeholder="Wall showcase" {...form.register('name')} />
        </Field>
        <div className={styles.grid}>
          <LengthUnitSelect />
          <LengthField form={form} name="widthMm" label={round ? 'Diameter' : ell ? 'Arm 1 length' : 'Width'} asText hint={ell ? 'Along the front' : undefined} error={e.widthMm?.message} />
          <LengthField form={form} name="heightMm" label="Height" asText error={e.heightMm?.message} />
          {!round && <LengthField form={form} name="depthMm" label={ell ? 'Arm 2 length' : 'Depth'} asText hint={ell ? 'Front to back' : undefined} error={e.depthMm?.message} />}
          <LengthField form={form} name="baseHeightMm" label="Base height" asText hint="The closed part below the display." error={e.baseHeightMm?.message} />
          <LengthField form={form} name="glassHeightMm" label="Glass height" asText hint="0 = no glass." error={e.glassHeightMm?.message} />
          <Field label="Glass in 3D" hint="Shows only where the glass height is above 0." error={e.glass?.message}>
            <Select {...form.register('glass')}>
              {(Object.keys(GLASS_LABELS) as GlassStyle[]).map((g) => <option key={g} value={g}>{GLASS_LABELS[g]}</option>)}
            </Select>
          </Field>
          <Field label="Shape" hint={isWallType(values.glass) ? 'The front of a wall showcase or niche.' : 'Seen from above, when the counter is free-standing.'} error={e.shape?.message}>
            <Select {...form.register('shape')}>
              {choices.map(([s, name]) => <option key={s} value={s}>{name}</option>)}
            </Select>
          </Field>
          {ell && (
            <ArmFields
              side={form.register('cornerSide')}
              sideError={e.cornerSide?.message}
              arm1={<LengthField form={form} name="arm1DepthMm" label="Arm 1 depth" asText hint="Front to back" error={e.arm1DepthMm?.message} />}
              arm2={<LengthField form={form} name="arm2DepthMm" label="Arm 2 depth" asText hint="Side to side" error={e.arm2DepthMm?.message} />}
            />
          )}
          <Field label="Floor plan colour" error={e.planColour?.message}>
            <span className={styles.colourField}>
              <input type="color" aria-label="Floor plan colour" value={colour.length === 7 ? colour.toLowerCase() : '#000000'} onChange={(ev) => form.setValue('planColour', ev.target.value.toUpperCase(), { shouldDirty: true })} />
              <Input className="mono" maxLength={7} spellCheck={false} {...form.register('planColour')} />
            </span>
          </Field>
        </div>
        <ShelfField form={form} name="shelfHeights" label={isWallType(values.glass) && Number(values.railGapMm) > 0 ? 'Row heights' : 'Shelf heights'} error={e.shelfHeights?.message} />
        <Checkbox label="On the wall (new units hang on the wall, nothing under them)" {...form.register('onWall')} />
        {onWall && (
          <div className={styles.grid}>
            <LengthField form={form} name="fromFloorMm" label="From floor" asText hint="Height of the unit's bottom above the floor." error={e.fromFloorMm?.message} />
          </div>
        )}
        <div className={styles.grid}>
          <FittingFields
            drawers={outline ? null : form.register('drawerCount', { setValueAs: Number })}
            drawerError={e.drawerCount?.message}
            mirror={isWallType(values.glass) ? form.register('mirrorBack') : null}
            lit={form.register('litShelves')}
            spotlight={isWallType(values.glass) ? form.register('topSpotlight') : null}
          />
          {isWallType(values.glass) && values.shape !== 'Hexagon' && (
            <FaceFields
              rails={<LengthField form={form} name="railGapMm" label="Dikko rails every" asText hint="0 = no rails" error={e.railGapMm?.message} />}
              across={form.register('nichesAcross', { setValueAs: Number })}
              down={form.register('nichesDown', { setValueAs: Number })}
              error={e.nichesAcross?.message ?? e.nichesDown?.message}
              flat={values.shape === 'Flat'}
            />
          )}
          {!(values.shape === 'Hexagon' && isWallType(values.glass)) && !outline && (
            <DeckFields
              style={form.register('deckStyle')}
              styleError={e.deckStyle?.message}
              steps={form.register('deckSteps', { setValueAs: Number })}
              stepsError={e.deckSteps?.message}
              deck={values.deckStyle}
              rise={<LengthField form={form} name="deckRiseMm" label="Back raised by" asText hint="How much higher the back is" error={e.deckRiseMm?.message} />}
            />
          )}
        </div>
        <Field label="Fill empty levels with" hint="Used by Fill empty levels on the Props tab. Automatic: necks on levels 25 cm high or more, earring or ring stands on lower ones." error={e.fillPropTypeId?.message}>
          <Select {...form.register('fillPropTypeId')}>
            <option value="">Automatic</option>
            {propTypes.filter((p) => p.isActive || String(p.id) === form.getValues('fillPropTypeId')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Checkbox label="Active" {...form.register('isActive')} />
      </WithUnitPreview>
    </SaveDialog>
  )
}

// ----- Extra charges -----

export function ChargesTab({ library }: { library: DesignLibrary | undefined }) {
  const { canCreate, canEdit, canDelete } = useLibraryRights()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [editing, setEditing] = useState<ExtraCharge | 'new' | null>(null)
  const [deleting, setDeleting] = useState<ExtraCharge | null>(null)
  const rateName = (id: number) => library?.options.taxRates.find((r) => r.id === id)?.name ?? ''
  const hsnCode = (id: number | null) => library?.options.hsnCodes.find((h) => h.id === id)?.code ?? ''

  const columns: Column<ExtraCharge>[] = [
    {
      id: 'name',
      header: 'Charge',
      primary: true,
      cell: (c) => (canEdit ? <button type="button" className={styles.linkButton} onClick={() => setEditing(c)}>{c.name}</button> : c.name),
    },
    { id: 'default', header: 'Default', phone: 'amount', align: 'end', value: (c) => (c.defaultPercent !== null ? `${c.defaultPercent}% of items` : formatINR(c.defaultAmount ?? 0)) },
    { id: 'gst', header: 'GST', phone: 'plain', value: (c) => rateName(c.taxRateId) },
    { id: 'hsn', header: 'HSN/SAC', mono: true, value: (c) => hsnCode(c.hsnCodeId) },
    { id: 'status', header: 'Status', cell: (c) => <StatusBadge active={c.isActive} /> },
    {
      id: 'actions',
      header: 'Actions',
      align: 'end',
      cell: (c) => canDelete && <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)} />,
    },
  ]

  return (
    <LibraryCard
      title="Extra charges"
      description="Offered by “Add charge” in the quotation editor. The amount is changed on each quotation, because it varies by customer."
      action={canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add charge</Button>}
    >
      <DataTable caption="Extra charges" columns={columns} data={library?.charges ?? []} getRowId={(c) => String(c.id)} loading={!library} empty={<State title="No charges yet" description={canCreate ? 'Use Add charge to make the first one.' : undefined} />} />
      {editing && library && <ChargeDialog library={library} charge={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="Quotations that already have this charge keep it."
          action="Delete charge"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteCharge(deleting.id)
            await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
            toast({ tone: 'success', title: `${deleting.name} deleted` })
          }}
        />
      )}
    </LibraryCard>
  )
}

function ChargeDialog({ library, charge, onClose }: { library: DesignLibrary; charge: ExtraCharge | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<ChargeValues>({
    resolver: zodResolver(chargeSchema),
    defaultValues: {
      name: charge?.name ?? '',
      kind: charge?.defaultPercent != null ? 'percent' : 'amount',
      value: String(charge?.defaultPercent ?? charge?.defaultAmount ?? '0'),
      taxRateId: charge ? String(charge.taxRateId) : '',
      hsnCodeId: charge?.hsnCodeId ? String(charge.hsnCodeId) : '',
      isActive: charge?.isActive ?? true,
    },
  })
  const e = form.formState.errors
  const kind = useWatch({ control: form.control, name: 'kind' })
  const keep = (id: string, current: string) => id === current

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveCharge(charge?.id ?? null, {
        name: v.name.trim(),
        defaultAmount: v.kind === 'amount' ? Number(v.value) : null,
        defaultPercent: v.kind === 'percent' ? Number(v.value) : null,
        taxRateId: Number(v.taxRateId),
        hsnCodeId: v.hsnCodeId ? Number(v.hsnCodeId) : null,
        isActive: v.isActive,
        version: charge?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      toast({ tone: 'success', title: charge ? 'Saved' : 'Charge added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'charge')
      if (fields.name) form.setError('name', { message: fields.name })
      if (fields.taxRateId) form.setError('taxRateId', { message: fields.taxRateId })
      if (fields.hsnCodeId) form.setError('hsnCodeId', { message: fields.hsnCodeId })
      if (fields.defaultAmount || fields.defaultPercent) form.setError('value', { message: fields.defaultAmount ?? fields.defaultPercent })
      setProblem(message)
    }
  })

  return (
    <SaveDialog title={charge ? `Edit ${charge.name}` : 'Add charge'} busy={form.formState.isSubmitting} problem={problem} onSave={() => void submit()} onClose={onClose}>
      <Field label="Name" required error={e.name?.message}>
        <Input autoFocus maxLength={60} placeholder="Transport" {...form.register('name')} />
      </Field>
      <Field label="Default">
        <ChoiceChips
          aria-label="Default as"
          value={kind}
          onChange={(k) => form.setValue('kind', k, { shouldDirty: true })}
          options={[{ value: 'amount', label: 'Amount (₹)' }, { value: 'percent', label: '% of the items' }]}
        />
      </Field>
      <Field label={kind === 'amount' ? 'Default amount' : 'Default %'} hint="Changed on each quotation." error={e.value?.message}>
        {kind === 'amount' ? <MoneyInput {...form.register('value')} /> : <NumberInput {...form.register('value')} />}
      </Field>
      <div className={styles.grid}>
        <Field label="GST" required error={e.taxRateId?.message}>
          <Select {...form.register('taxRateId')}>
            <option value="">Choose…</option>
            {library.options.taxRates.filter((r) => r.isActive || keep(String(r.id), form.getValues('taxRateId'))).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        <Field label="HSN/SAC" hint="Optional; used on invoices later." error={e.hsnCodeId?.message}>
          <Select {...form.register('hsnCodeId')}>
            <option value="">None</option>
            {library.options.hsnCodes.filter((h) => h.isActive || keep(String(h.id), form.getValues('hsnCodeId'))).map((h) => <option key={h.id} value={h.id}>{`${h.code} ${h.description}`}</option>)}
          </Select>
        </Field>
      </div>
      <Checkbox label="Active" hint="Switched-off charges are not offered on new quotations." {...form.register('isActive')} />
    </SaveDialog>
  )
}

// ----- Base types (task E.8b) -----

/** The bases the Site designer adds in one tap, with their selling price; a sub-base type is offered by "Add sub-base". */
export function BaseTypesTab({ library }: { library: DesignLibrary | undefined }) {
  const { canCreate, canEdit, canDelete } = useLibraryRights()
  const queryClient = useQueryClient()
  const toast = useToast()
  const lengthUnit = useLengthUnit()
  const [editing, setEditing] = useState<BaseType | 'new' | null>(null)
  const [deleting, setDeleting] = useState<BaseType | null>(null)

  const columns: Column<BaseType>[] = [
    {
      id: 'name', header: 'Base type', primary: true,
      cell: (t) => (canEdit ? <button type="button" className={styles.linkButton} onClick={() => setEditing(t)}>{t.name}</button> : t.name),
    },
    { id: 'kind', header: 'Kind', phone: 'plain', value: (t) => (t.isSubBase ? 'Sub-base' : 'Base') },
    { id: 'size', header: 'Size', phone: 'plain', value: (t) => `${BASE_SHAPE_NAMES[t.shape]} · ${formatSize([t.widthMm, t.depthMm, t.heightMm], lengthUnit)}${t.tiers > 1 ? ` · ${t.tiers} tiers` : ''}` },
    { id: 'rate', header: 'Price', phone: 'amount', money: (t) => t.rate || null },
    { id: 'status', header: 'Status', cell: (t) => <StatusBadge active={t.isActive} /> },
    {
      id: 'actions', header: 'Actions', align: 'end',
      cell: (t) => canDelete && <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${t.name}`} onClick={() => setDeleting(t)} />,
    },
  ]

  return (
    <LibraryCard
      title="Base types"
      description="Offered in one tap on the Site designer's Props tab. The price of one goes on the quotation; it can be changed on each base."
      action={canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add base type</Button>}
    >
      <DataTable caption="Base types" columns={columns} data={library?.baseTypes ?? []} getRowId={(t) => String(t.id)} loading={!library} empty={<State title="No base types yet" description={canCreate ? 'Use Add base type to make the first one.' : undefined} />} />
      {editing && library && <BaseTypeDialog type={editing === 'new' ? null : editing} library={library} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="Designs that already have this base keep it, with its size and price."
          action="Delete base type"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteBaseType(deleting.id)
            await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
            await queryClient.invalidateQueries({ queryKey: ['site-designs', 'options'] })
            toast({ tone: 'success', title: `${deleting.name} deleted` })
          }}
        />
      )}
    </LibraryCard>
  )
}

function BaseTypeDialog({ type, library, onClose }: { type: BaseType | null; library: DesignLibrary; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<BaseTypeValues>({
    resolver: zodResolver(baseTypeSchema),
    defaultValues: {
      name: type?.name ?? '',
      isSubBase: type?.isSubBase ?? false,
      shape: type?.shape ?? 'Rectangle',
      widthMm: String(type?.widthMm ?? 300),
      depthMm: String(type?.depthMm ?? 300),
      heightMm: String(type?.heightMm ?? 60),
      tiers: String(type?.tiers ?? 1),
      stepMm: String(type?.stepMm ?? DEFAULT_STEP_MM),
      rate: String(type?.rate ?? 0),
      hsnCodeId: type?.hsnCodeId ? String(type.hsnCodeId) : '',
      isActive: type?.isActive ?? true,
    },
  })
  const e = form.formState.errors
  const live = useWatch({ control: form.control }) as BaseTypeValues
  const { shape, tiers } = live
  const n = (v: string) => Number(v) || 0
  const piece = { base: {
    onBase: 0, shape, widthMm: n(live.widthMm), depthMm: shape === 'Round' ? n(live.widthMm) : n(live.depthMm), heightMm: n(live.heightMm),
    tiers: Math.min(n(tiers), 10), stepMm: n(live.stepMm), colourId: null, printBackdropId: null, printOn: 'None' as const,
  } }

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveBaseType(type?.id ?? null, {
        name: v.name.trim(), isSubBase: v.isSubBase, shape: v.shape,
        widthMm: Number(v.widthMm), depthMm: v.shape === 'Round' ? Number(v.widthMm) : Number(v.depthMm), heightMm: Number(v.heightMm),
        tiers: Number(v.tiers), stepMm: Number(v.stepMm), rate: Number(v.rate), hsnCodeId: v.hsnCodeId ? Number(v.hsnCodeId) : null, isActive: v.isActive, version: type?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      await queryClient.invalidateQueries({ queryKey: ['site-designs', 'options'] })
      toast({ tone: 'success', title: type ? 'Saved' : 'Base type added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'base type')
      for (const k of ['name', 'widthMm', 'depthMm', 'heightMm', 'tiers', 'stepMm', 'rate', 'hsnCodeId'] as const) if (fields[k]) form.setError(k, { message: fields[k] })
      setProblem(message)
    }
  })

  return (
    <SaveDialog title={type ? `Edit ${type.name}` : 'Add base type'} busy={form.formState.isSubmitting} problem={problem} onSave={() => void submit()} onClose={onClose} wide>
      <WithUnitPreview piece={piece} library={library}>
      <Field label="Name" required error={e.name?.message}>
        <Input autoFocus maxLength={60} placeholder="3-tier round" {...form.register('name')} />
      </Field>
      <Checkbox label="Sub-base" hint="Offered by “Add sub-base”, to stand on another base." {...form.register('isSubBase')} />
      <div className={styles.grid}>
        <Field label="Shape">
          <Select {...form.register('shape')}>
            {BASE_SHAPES.map((s) => <option key={s} value={s}>{BASE_SHAPE_NAMES[s]}</option>)}
          </Select>
        </Field>
        <LengthField form={form} name="widthMm" label={shape === 'Round' ? 'Across' : 'Width'} asText error={e.widthMm?.message} />
        {shape !== 'Round' && <LengthField form={form} name="depthMm" label="Depth" asText error={e.depthMm?.message} />}
        <LengthField form={form} name="heightMm" label="Height" asText hint="All tiers together" error={e.heightMm?.message} />
        <Field label="Tiers" hint="1 = a plain block" error={e.tiers?.message}>
          <NumberInput inputMode="numeric" {...form.register('tiers')} />
        </Field>
        {Number(tiers) > 1 && <LengthField form={form} name="stepMm" label="Step in" asText hint="Each tier smaller all round" error={e.stepMm?.message} />}
      </div>
      <Field label="Price of one (₹)" hint="Changed on each base or quotation if needed." error={e.rate?.message}>
        <MoneyInput {...form.register('rate')} />
      </Field>
      <HsnField codes={library.options.hsnCodes} current={type?.hsnCodeId ?? null} error={e.hsnCodeId?.message} {...form.register('hsnCodeId')} />
      <Checkbox label="Active" hint="Switched-off base types are not offered on the Props tab." {...form.register('isActive')} />
      </WithUnitPreview>
    </SaveDialog>
  )
}

// ----- Tray types (task E.9) -----

/** The trays the Site designer adds in one tap (ring boxes, earring and pendant trays), with their selling price. */
export function TrayTypesTab({ library }: { library: DesignLibrary | undefined }) {
  const { canCreate, canEdit, canDelete } = useLibraryRights()
  const queryClient = useQueryClient()
  const toast = useToast()
  const lengthUnit = useLengthUnit()
  const [editing, setEditing] = useState<TrayType | 'new' | null>(null)
  const [deleting, setDeleting] = useState<TrayType | null>(null)

  const columns: Column<TrayType>[] = [
    {
      id: 'name', header: 'Tray type', primary: true,
      cell: (t) => (canEdit ? <button type="button" className={styles.linkButton} onClick={() => setEditing(t)}>{t.name}</button> : t.name),
    },
    { id: 'pads', header: 'Pads', phone: 'plain', value: (t) => padText(t) },
    { id: 'size', header: 'Size', phone: 'plain', value: (t) => `${formatSize([t.widthMm, t.depthMm, t.heightMm], lengthUnit)}` },
    { id: 'rate', header: 'Price', phone: 'amount', money: (t) => t.rate || null },
    { id: 'status', header: 'Status', cell: (t) => <StatusBadge active={t.isActive} /> },
    {
      id: 'actions', header: 'Actions', align: 'end',
      cell: (t) => canDelete && <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${t.name}`} onClick={() => setDeleting(t)} />,
    },
  ]

  return (
    <LibraryCard
      title="Tray types"
      description="Offered in one tap on the Site designer's Props tab. The price of one tray (pads included) goes on the quotation; it can be changed on each design."
      action={canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add tray type</Button>}
    >
      <DataTable caption="Tray types" columns={columns} data={library?.trayTypes ?? []} getRowId={(t) => String(t.id)} loading={!library} empty={<State title="No tray types yet" description={canCreate ? 'Use Add tray type to make the first one.' : undefined} />} />
      {editing && library && <TrayTypeDialog type={editing === 'new' ? null : editing} library={library} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="Designs that already have these trays keep them, with their size and price."
          action="Delete tray type"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteTrayType(deleting.id)
            await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
            await queryClient.invalidateQueries({ queryKey: ['site-designs', 'options'] })
            toast({ tone: 'success', title: `${deleting.name} deleted` })
          }}
        />
      )}
    </LibraryCard>
  )
}

function TrayTypeDialog({ type, library, onClose }: { type: TrayType | null; library: DesignLibrary; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<TrayTypeValues>({
    resolver: zodResolver(trayTypeSchema),
    defaultValues: {
      name: type?.name ?? '',
      padType: type?.padType ?? 'RingSlot',
      widthMm: String(type?.widthMm ?? 350),
      depthMm: String(type?.depthMm ?? 250),
      heightMm: String(type?.heightMm ?? 40),
      rows: String(type?.rows ?? 4),
      columns: String(type?.columns ?? 5),
      rate: String(type?.rate ?? 0),
      hsnCodeId: type?.hsnCodeId ? String(type.hsnCodeId) : '',
      isActive: type?.isActive ?? true,
    },
  })
  const e = form.formState.errors
  const live = useWatch({ control: form.control }) as TrayTypeValues
  const n = (v: string) => Number(v) || 0
  const piece = { tray: {
    shelf: 0, count: 1, padType: live.padType, widthMm: n(live.widthMm), depthMm: n(live.depthMm), heightMm: n(live.heightMm),
    rows: Math.min(n(live.rows), 12), columns: Math.min(n(live.columns), 12), colourId: null, padColourId: null,
  } }

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveTrayType(type?.id ?? null, {
        name: v.name.trim(), padType: v.padType, widthMm: Number(v.widthMm), depthMm: Number(v.depthMm), heightMm: Number(v.heightMm),
        rows: Number(v.rows), columns: Number(v.columns), rate: Number(v.rate), hsnCodeId: v.hsnCodeId ? Number(v.hsnCodeId) : null, isActive: v.isActive, version: type?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      await queryClient.invalidateQueries({ queryKey: ['site-designs', 'options'] })
      toast({ tone: 'success', title: type ? 'Saved' : 'Tray type added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'tray type')
      for (const k of ['name', 'widthMm', 'depthMm', 'heightMm', 'rows', 'columns', 'rate', 'hsnCodeId'] as const) if (fields[k]) form.setError(k, { message: fields[k] })
      setProblem(message)
    }
  })

  return (
    <SaveDialog title={type ? `Edit ${type.name}` : 'Add tray type'} busy={form.formState.isSubmitting} problem={problem} onSave={() => void submit()} onClose={onClose} wide>
      <WithUnitPreview piece={piece} library={library}>
      <Field label="Name" required error={e.name?.message}>
        <Input autoFocus maxLength={60} placeholder="Ring tray 4 × 5" {...form.register('name')} />
      </Field>
      <div className={styles.grid}>
        <Field label="Pads">
          <Select {...form.register('padType')}>
            {PAD_TYPES.map((p) => <option key={p} value={p}>{PAD_NAMES[p]}</option>)}
          </Select>
        </Field>
        <Field label="Rows" hint="Front to back" error={e.rows?.message}>
          <NumberInput inputMode="numeric" {...form.register('rows')} />
        </Field>
        <Field label="Columns" hint="Across" error={e.columns?.message}>
          <NumberInput inputMode="numeric" {...form.register('columns')} />
        </Field>
        <LengthField form={form} name="widthMm" label="Width" asText error={e.widthMm?.message} />
        <LengthField form={form} name="depthMm" label="Depth" asText error={e.depthMm?.message} />
        <LengthField form={form} name="heightMm" label="Height" asText error={e.heightMm?.message} />
      </div>
      <Field label="Price of one tray (₹)" hint="Pads included. Changed on each design or quotation if needed." error={e.rate?.message}>
        <MoneyInput {...form.register('rate')} />
      </Field>
      <HsnField codes={library.options.hsnCodes} current={type?.hsnCodeId ?? null} error={e.hsnCodeId?.message} {...form.register('hsnCodeId')} />
      <Checkbox label="Active" hint="Switched-off tray types are not offered on the Props tab." {...form.register('isActive')} />
      </WithUnitPreview>
    </SaveDialog>
  )
}

// ----- Walk mode (task D.6) -----

/** The eye height of walk mode, for every design of the company. Saved with its own button (one number). */
export function WalkTab({ library }: { library: DesignLibrary | undefined }) {
  const { canEdit } = useLibraryRights()
  const queryClient = useQueryClient()
  const toast = useToast()
  const saved = library ? String(library.walk.eyeHeightMm) : ''
  const form = useForm<WalkValues>({ resolver: zodResolver(walkSchema), values: { eyeHeightMm: saved }, resetOptions: { keepDirtyValues: true } })
  const submit = form.handleSubmit(async (v) => {
    try {
      await saveWalk(Number(v.eyeHeightMm))
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      await queryClient.invalidateQueries({ queryKey: ['site-designs', 'options'] })
      toast({ tone: 'success', title: 'Eye height saved' })
    } catch (err) {
      const { message } = saveProblem(err, 'eye height')
      form.setError('eyeHeightMm', { message })
    }
  })

  return (
    <LibraryCard title="Walk mode" description="How high the eyes are when walking through a shop design in 3D. Most people: 1,500 to 1,700 mm.">
      <form className={styles.walkForm} onSubmit={(e) => void submit(e)}>
        <LengthField form={form} name="eyeHeightMm" label="Eye height" asText readOnly={!canEdit} hint="From the floor, 1,000 to 2,000 mm." error={form.formState.errors.eyeHeightMm?.message} />
        {canEdit && <div><Button type="submit" variant="primary" loading={form.formState.isSubmitting} disabled={!form.formState.isDirty}>Save</Button></div>}
      </form>
    </LibraryCard>
  )
}
