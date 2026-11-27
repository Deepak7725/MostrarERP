import { Controller, useWatch, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { Card, CardBody, CardHeader, Field, NumberInput, Select, SwatchPicker } from '../../shared/ui'
import type { Surface } from '../design-library/designLibraryApi'
import { coloursFor, makeLook, type Library, type ScenePart } from './scene/look'
import { toNumber, type SiteDesignValues } from './siteDesignSchema'
import styles from './SiteDesigns.module.css'

// The look of a shop design (task D.4, docs/06 §4–5): theme, shop surfaces, wall finishes and unit finishes, all picked
// from the palette with swatches. Decided 27 Nov 2026: the 3D view changes at once; the Save button stores it.

type ColourPath = FieldPath<SiteDesignValues>

/** One palette pick: swatches for the colours allowed on that surface; the first swatch = use the theme (or the shop's). */
export function ColourField({ form, name, label, surface, part, library, fallbackId, fallbackLabel }: {
  form: UseFormReturn<SiteDesignValues>
  name: ColourPath
  label: string
  surface: Surface
  part: ScenePart
  library: Library
  /** What a blank pick falls back to before the theme, for example the shop's wall finish for a single wall. */
  fallbackId?: number | null
  fallbackLabel?: string
}) {
  const themeId = useWatch({ control: form.control, name: 'themeId' })
  const look = makeLook(library, themeId ? Number(themeId) : null)
  const fallback = (fallbackId ? library.colours.find((c) => c.id === fallbackId) : null) ?? look.themeColour(part)
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} error={fieldState.error?.message}>
          <SwatchPicker
            aria-label={label}
            options={coloursFor(library.colours, surface, field.value as number | null)}
            value={(field.value as number | null) ?? null}
            onChange={field.onChange}
            defaultLabel={fallbackId ? (fallbackLabel ?? 'Shop') : 'Theme'}
            defaultSwatch={fallback}
          />
        </Field>
      )}
    />
  )
}

/** Theme, wall thickness and the shop's floor, ceiling and wall finish. */
export function LookCard({ form, library }: { form: UseFormReturn<SiteDesignValues>; library: Library }) {
  const e = form.formState.errors
  const themeId = useWatch({ control: form.control, name: 'themeId' })
  const themes = library.themes.filter((t) => t.isActive || String(t.id) === themeId)
  return (
    <Card>
      <CardHeader title="Look" description="Pick a theme for the whole floor, then change any surface. The 3D view shows it at once." />
      <CardBody>
        <div className={styles.formGrid}>
          <Field label="Theme" error={e.themeId?.message}>
            <Select {...form.register('themeId')}>
              <option value="">None (plain colours)</option>
              {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          <Field label="Wall thickness (mm)" hint="For drawing only. One thickness for every wall." error={e.wallThicknessMm?.message}>
            <NumberInput inputMode="numeric" {...form.register('wallThicknessMm', { setValueAs: toNumber })} />
          </Field>
          <ColourField form={form} name="floorColourId" label="Floor" surface="Floor" part="floor" library={library} />
          <ColourField form={form} name="wallColourId" label="Walls" surface="Wall" part="wall" library={library} />
          <ColourField form={form} name="ceilingColourId" label="Ceiling" surface="Ceiling" part="ceiling" library={library} />
        </div>
      </CardBody>
    </Card>
  )
}

/** A unit's backdrop picture and finishes, in the unit dialog. Blank = the theme's. */
export function UnitFinishFields({ form, path, library }: {
  form: UseFormReturn<SiteDesignValues>
  path: `walls.${number}.units.${number}` | `freeUnits.${number}`
  library: Library
}) {
  const p = path as `freeUnits.${number}`
  const themeId = useWatch({ control: form.control, name: 'themeId' })
  const backdropId = useWatch({ control: form.control, name: `${p}.backdropId` })
  const themeBackdrop = makeLook(library, themeId ? Number(themeId) : null).backdrop(null)
  const backdrops = library.backdrops.filter((b) => b.isActive || b.id === backdropId)
  return (
    <div className={styles.finishes}>
      <h3 className={styles.finishTitle}>Backdrop and finishes</h3>
      <Field label="Backdrop" hint="The picture on the back panel.">
        <Select
          value={backdropId ?? ''}
          onChange={(ev) => form.setValue(`${p}.backdropId`, ev.target.value ? Number(ev.target.value) : null, { shouldDirty: true })}
        >
          <option value="">Theme{themeBackdrop ? `: ${themeBackdrop.name}` : ' (none)'}</option>
          {backdrops.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      </Field>
      <ColourField form={form} name={`${p}.cabinetColourId`} label="Cabinet" surface="Cabinet" part="cabinet" library={library} />
      <ColourField form={form} name={`${p}.shelfColourId`} label="Shelves" surface="Cabinet" part="shelf" library={library} />
      <ColourField form={form} name={`${p}.pillarColourId`} label="Pillar" surface="Cabinet" part="pillar" library={library} />
      <ColourField form={form} name={`${p}.glassColourId`} label="Glass tint" surface="Cabinet" part="glass" library={library} />
      <ColourField form={form} name={`${p}.boardColourId`} label="Boards" surface="Board" part="board" library={library} />
    </div>
  )
}
