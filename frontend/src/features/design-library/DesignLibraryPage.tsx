import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { LengthUnitSelect } from '../../shared/length/LengthField'
import {
  Button, Card, Checkbox, DataTable, Field, Input, Notice, PageHeader, SearchInput, Select, State,
  Tabs, TabsContent, TabsList, TabsTrigger, Toolbar, useToast, type Column,
} from '../../shared/ui'
import { LibraryCard, SaveDialog, StatusBadge, Swatch } from './LibraryParts'
import { useLibraryRights } from './libraryRights'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import { BackdropsTab } from './BackdropsTab'
import { BaseTypesTab, ChargesTab, TrayTypesTab, UnitTypesTab, WalkTab } from './LibraryTabs'
import { PropsTab } from './PropsTab'
import {
  deleteColour, deleteTheme, getLibrary, LIBRARY_KEY, MATERIALS, saveColour, saveTheme, SURFACES, THEME_SLOTS,
  type DesignLibrary, type DesignTheme, type PaletteColour,
} from './designLibraryApi'
import { colourSchema, picksInput, themeSchema, type ColourValues, type ThemeValues } from './designSchema'
import styles from './DesignLibrary.module.css'

const TABS = [
  { slug: 'colours', label: 'Colours' },
  { slug: 'themes', label: 'Themes' },
  { slug: 'unit-types', label: 'Unit types' },
  { slug: 'backdrops', label: 'Backdrops' },
  { slug: 'props', label: 'Props' },
  { slug: 'base-types', label: 'Base types' },
  { slug: 'tray-types', label: 'Tray types' },
  { slug: 'charges', label: 'Extra charges' },
  { slug: 'walk', label: 'Walk mode' },
] as const

/**
 * The Design library (task D.1, docs/06 §5): what the Site designer draws from. The Owner keeps it; salespeople look and
 * add backdrops. The libraries are short, so the page loads them whole and filters on the device.
 */
export function DesignLibraryPage() {
  const { tab } = useParams()
  const navigate = useNavigate()
  const library = useQuery({ queryKey: LIBRARY_KEY, queryFn: ({ signal }) => getLibrary(signal) })
  if (!tab || !TABS.some((t) => t.slug === tab)) return <Navigate to="/design-library/colours" replace />

  return (
    <>
      <PageHeader title="Design library" description="Colours, themes, unit types, backdrops, 3D props, base types, tray types, extra charges and walk mode used by the Site designer." actions={<LengthUnitSelect />} />
      {library.isLoadingError ? (
        <Card>
          <State kind="error" title="Could not load the design library" action={<Button onClick={() => void library.refetch()}>Try again</Button>} />
        </Card>
      ) : (
        <Tabs value={tab} onValueChange={(t) => void navigate(`/design-library/${t}`)}>
          <TabsList aria-label="Design library" className={styles.tabs}>
            {TABS.map((t) => <TabsTrigger key={t.slug} value={t.slug}>{t.label}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="colours"><ColoursTab library={library.data} /></TabsContent>
          <TabsContent value="themes"><ThemesTab library={library.data} /></TabsContent>
          <TabsContent value="unit-types"><UnitTypesTab library={library.data} /></TabsContent>
          <TabsContent value="backdrops"><BackdropsTab library={library.data} /></TabsContent>
          <TabsContent value="props"><PropsTab library={library.data} /></TabsContent>
          <TabsContent value="base-types"><BaseTypesTab library={library.data} /></TabsContent>
          <TabsContent value="tray-types"><TrayTypesTab library={library.data} /></TabsContent>
          <TabsContent value="charges"><ChargesTab library={library.data} /></TabsContent>
          <TabsContent value="walk"><WalkTab library={library.data} /></TabsContent>
        </Tabs>
      )}
    </>
  )
}

// ----- Colours -----

function ColoursTab({ library }: { library: DesignLibrary | undefined }) {
  const { canCreate, canEdit, canDelete } = useLibraryRights()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [showOff, setShowOff] = useState(false)
  const [editing, setEditing] = useState<PaletteColour | 'new' | null>(null)
  const [deleting, setDeleting] = useState<PaletteColour | null>(null)
  const q = search.trim().toLowerCase()
  const rows = (library?.colours ?? []).filter(
    (c) => (showOff || c.isActive) && (!q || `${c.name} ${c.code ?? ''} ${c.material}`.toLowerCase().includes(q)),
  )

  const columns: Column<PaletteColour>[] = [
    {
      id: 'name',
      header: 'Colour',
      primary: true,
      hideable: false,
      cell: (c) => (
        <span className={styles.named}>
          <Swatch hex={c.hex} />
          {canEdit ? <button type="button" className={styles.linkButton} onClick={() => setEditing(c)}>{c.name}</button> : c.name}
        </span>
      ),
    },
    { id: 'material', header: 'Material', phone: 'plain', value: (c) => c.material },
    { id: 'hex', header: 'Colour code', phone: 'plain', mono: true, value: (c) => c.hex },
    { id: 'usedFor', header: 'Used for', value: (c) => c.usedFor.join(', ') },
    { id: 'status', header: 'Status', cell: (c) => <StatusBadge active={c.isActive} /> },
    {
      id: 'actions',
      header: 'Actions',
      align: 'end',
      hideable: false,
      cell: (c) => canDelete && !c.inUse && <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)} />,
    },
  ]

  return (
    <LibraryCard
      title="Colour and material palette"
      description="Every surface in a shop design picks from these swatches, so every colour can be made in the workshop. A colour used in a theme can be switched off but not deleted."
      action={canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add colour</Button>}
      toolbar={
        <Toolbar filtersOn={showOff ? 1 : 0}>
          <SearchInput label="Search colours" placeholder="Name, code or material" value={search} onChange={setSearch} />
          <Checkbox label="Show switched-off" checked={showOff} onChange={(ev) => setShowOff(ev.target.checked)} />
        </Toolbar>
      }
    >
      <DataTable
        caption="Palette"
        columns={columns}
        data={rows}
        getRowId={(c) => String(c.id)}
        loading={!library}
        empty={<State title={q ? 'No colour matches' : 'No colours yet'} description={canCreate && !q ? 'Use Add colour to make the first one.' : undefined} />}
      />
      {editing && library && <ColourDialog library={library} colour={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="Only a colour that no theme uses can be deleted."
          action="Delete colour"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteColour(deleting.id)
            await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
            toast({ tone: 'success', title: `${deleting.name} deleted` })
          }}
        />
      )}
    </LibraryCard>
  )
}

function ColourDialog({ library, colour, onClose }: { library: DesignLibrary; colour: PaletteColour | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<ColourValues>({
    resolver: zodResolver(colourSchema),
    defaultValues: {
      name: colour?.name ?? '',
      code: colour?.code ?? '',
      material: colour?.material ?? 'Velvet',
      hex: colour?.hex ?? '#C9A227',
      usedFor: colour?.usedFor ?? ['Prop'],
      catalogueOptionId: colour?.catalogueOptionId ? String(colour.catalogueOptionId) : '',
      isActive: colour?.isActive ?? true,
    },
  })
  const e = form.formState.errors
  const hex = useWatch({ control: form.control, name: 'hex' })
  const options = library.options.catalogueOptions.filter((o) => o.isActive || String(o.id) === form.getValues('catalogueOptionId'))

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveColour(colour?.id ?? null, {
        name: v.name.trim(),
        code: v.code.trim() || null,
        material: v.material,
        hex: v.hex.toUpperCase(),
        usedFor: v.usedFor,
        catalogueOptionId: v.catalogueOptionId ? Number(v.catalogueOptionId) : null,
        isActive: v.isActive,
        version: colour?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      toast({ tone: 'success', title: colour ? 'Saved' : 'Colour added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'colour')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof ColourValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <SaveDialog
      title={colour ? `Edit ${colour.name}` : 'Add colour'}
      description={colour?.inUse ? 'A theme uses this colour: it can be switched off but not deleted.' : undefined}
      busy={form.formState.isSubmitting}
      problem={problem}
      onSave={() => void submit()}
      onClose={onClose}
    >
      <div className={styles.grid}>
        <Field label="Name" required error={e.name?.message}>
          <Input autoFocus maxLength={60} placeholder="Navy velvet" {...form.register('name')} />
        </Field>
        <Field label="Code" hint="Optional, saved in capitals." error={e.code?.message}>
          <Input className="mono" maxLength={20} spellCheck={false} {...form.register('code')} />
        </Field>
        <Field label="Material" required hint="Sets how it looks in 3D: shine, roughness, see-through." error={e.material?.message}>
          <Select {...form.register('material')}>
            {MATERIALS.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
        </Field>
        <Field label="Colour" required error={e.hex?.message}>
          <span className={styles.colourField}>
            <input type="color" aria-label="Pick the colour" value={hex.length === 7 ? hex.toLowerCase() : '#000000'} onChange={(ev) => form.setValue('hex', ev.target.value.toUpperCase(), { shouldDirty: true })} />
            <Input className="mono" maxLength={7} spellCheck={false} {...form.register('hex')} />
          </span>
        </Field>
      </div>
      <fieldset className={styles.stack}>
        <legend className={styles.meta}>May be used for (at least one)</legend>
        <div className={styles.checkGrid}>
          {SURFACES.map((s) => <Checkbox key={s} label={s} value={s} {...form.register('usedFor')} />)}
        </div>
        {e.usedFor && <Notice tone="bad">{e.usedFor.message}</Notice>}
      </fieldset>
      <Field label="Catalogue finish or colour" hint="Optional: the finish a quotation line names for this swatch.">
        <Select {...form.register('catalogueOptionId')}>
          <option value="">None</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </Select>
      </Field>
      <Checkbox label="Active" hint="Switched-off colours stay in older designs but can't be picked for new ones." {...form.register('isActive')} />
    </SaveDialog>
  )
}

// ----- Themes -----

function ThemesTab({ library }: { library: DesignLibrary | undefined }) {
  const { canCreate, canEdit, canDelete } = useLibraryRights()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [editing, setEditing] = useState<DesignTheme | 'new' | null>(null)
  const [deleting, setDeleting] = useState<DesignTheme | null>(null)
  const colours = new Map((library?.colours ?? []).map((c) => [c.id, c]))

  const columns: Column<DesignTheme>[] = [
    {
      id: 'name',
      header: 'Theme',
      primary: true,
      cell: (t) => (canEdit ? <button type="button" className={styles.linkButton} onClick={() => setEditing(t)}>{t.name}</button> : t.name),
    },
    {
      id: 'swatches',
      header: 'Colours',
      phone: 'plain',
      cell: (t) => (
        <span className={styles.swatchRow}>
          {THEME_SLOTS.filter(({ slot }) => t.picks[slot]).map(({ slot, label }) => {
            const c = colours.get(t.picks[slot]!)
            return <Swatch key={slot} hex={c?.hex} label={`${label}: ${c?.name ?? 'removed colour'}`} />
          })}
          {Object.keys(t.picks).length === 0 && <span className={styles.meta}>No colours picked</span>}
        </span>
      ),
    },
    { id: 'status', header: 'Status', cell: (t) => <StatusBadge active={t.isActive} /> },
    {
      id: 'actions',
      header: 'Actions',
      align: 'end',
      cell: (t) => canDelete && <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${t.name}`} onClick={() => setDeleting(t)} />,
    },
  ]

  return (
    <LibraryCard
      title="Themes"
      description="A named set of palette colours for a whole floor. Every part is optional; a unit or prop can still be changed on its own."
      action={canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add theme</Button>}
    >
      <DataTable
        caption="Themes"
        columns={columns}
        data={library?.themes ?? []}
        getRowId={(t) => String(t.id)}
        loading={!library}
        empty={<State title="No themes yet" description={canCreate ? 'Make the first theme from the palette.' : undefined} />}
      />
      {editing && library && <ThemeDialog library={library} theme={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="The colours stay in the palette."
          action="Delete theme"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteTheme(deleting.id)
            await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
            toast({ tone: 'success', title: `${deleting.name} deleted` })
          }}
        />
      )}
    </LibraryCard>
  )
}

function ThemeDialog({ library, theme, onClose }: { library: DesignLibrary; theme: DesignTheme | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<ThemeValues>({
    resolver: zodResolver(themeSchema),
    defaultValues: {
      name: theme?.name ?? '',
      picks: Object.fromEntries(THEME_SLOTS.map(({ slot }) => [slot, theme?.picks[slot] ? String(theme.picks[slot]) : ''])),
      backdropId: theme?.backdropId ? String(theme.backdropId) : '',
      isActive: theme?.isActive ?? true,
    },
  })
  const picks = useWatch({ control: form.control, name: 'picks' })
  const e = form.formState.errors
  const byId = new Map(library.colours.map((c) => [String(c.id), c]))

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveTheme(theme?.id ?? null, {
        name: v.name.trim(),
        picks: picksInput(v.picks),
        backdropId: v.backdropId ? Number(v.backdropId) : null,
        isActive: v.isActive,
        version: theme?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      toast({ tone: 'success', title: theme ? 'Saved' : 'Theme added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'theme')
      const slotErrors = Object.entries(fields).filter(([k]) => k.startsWith('picks.'))
      if (fields.name) form.setError('name', { message: fields.name })
      setProblem(slotErrors.length > 0 ? `${slotErrors.length === 1 ? 'One colour is' : 'Some colours are'} switched off or not allowed for that part. Choose again.` : message)
    }
  })

  return (
    <SaveDialog title={theme ? `Edit ${theme.name}` : 'Add theme'} busy={form.formState.isSubmitting} problem={problem} onSave={() => void submit()} onClose={onClose} wide>
      <Field label="Name" required error={e.name?.message}>
        <Input autoFocus maxLength={60} placeholder="Gold, beige and acrylic" {...form.register('name')} />
      </Field>
      <div className={styles.slots}>
        {THEME_SLOTS.map(({ slot, label, surface }) => {
          const current = picks?.[slot] ?? ''
          const choices = library.colours.filter((c) => (c.isActive && c.usedFor.includes(surface)) || String(c.id) === current)
          return (
            <div key={slot} className={styles.slot}>
              <Swatch large hex={byId.get(current)?.hex} />
              <Field label={label}>
                <Select {...form.register(`picks.${slot}`)}>
                  <option value="">Not set</option>
                  {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            </div>
          )
        })}
      </div>
      <Field label="Default backdrop" hint="Optional, from the Backdrops tab.">
        <Select {...form.register('backdropId')}>
          <option value="">None</option>
          {library.backdrops.filter((b) => b.isActive || String(b.id) === form.getValues('backdropId')).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      </Field>
      <Checkbox label="Active" {...form.register('isActive')} />
    </SaveDialog>
  )
}
