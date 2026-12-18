import { useEffect, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { LengthField, LengthUnitSelect } from '../../shared/length/LengthField'
import { formatSize, useLengthUnit } from '../../shared/length/lengthUnit'
import { Badge, Button, Checkbox, ChoiceChips, Field, Input, MoneyInput, Notice, SearchInput, Select, Skeleton, State, Toolbar, useToast } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { SCREENS, usePermission } from '../auth/permissions'
import { shrink } from '../catalogue/shrinkPhoto'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import { HsnField, LibraryCard, SaveDialog } from './LibraryParts'
import { useLibraryRights } from './libraryRights'
import {
  addBackdrop, backdropImageUrl, deleteBackdrop, LIBRARY_KEY, PRICING_LABELS, replaceBackdropImage, updateBackdrop,
  type Backdrop, type BackdropInput, type DesignLibrary,
} from './designLibraryApi'
import { backdropSchema, type BackdropValues } from './designSchema'
import styles from './DesignLibrary.module.css'

/** Backdrop pictures are kept at most 2048 px on the longest side (docs/06 §5.3). */
const MAX_SIDE = 2048

/**
 * Backdrops (docs/06 §5.3): pictures for the back of a unit. Salespeople may add them (saved from Pinterest and marked
 * Reference); only the Owner changes or deletes them. The app never searches Pinterest itself.
 */
export function BackdropsTab({ library }: { library: DesignLibrary | undefined }) {
  const unit = useLengthUnit()
  const { canEdit, canDelete } = useLibraryRights()
  const canAdd = usePermission(SCREENS.siteDesignBackdrops, 'create')
  const queryClient = useQueryClient()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [source, setSource] = useState('')
  const [editing, setEditing] = useState<Backdrop | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Backdrop | null>(null)
  const q = search.trim().toLowerCase()
  const rows = (library?.backdrops ?? []).filter(
    (b) => (!source || b.source === source) && (!q || `${b.name} ${b.tags ?? ''}`.toLowerCase().includes(q)),
  )

  return (
    <LibraryCard
      title="Backdrops"
      description="Pictures for the back of a unit. Save a Pinterest idea to your device, upload it here and mark it Reference: shared links and PDFs will say “Design reference”."
      action={canAdd && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add backdrop</Button>}
      toolbar={
        <Toolbar>
          <SearchInput label="Search backdrops" placeholder="Name or tag" value={search} onChange={setSearch} />
          <Select aria-label="Source" value={source} onChange={(ev) => setSource(ev.target.value)}>
            <option value="">All sources</option>
            <option value="Own">Own design</option>
            <option value="Reference">Reference</option>
          </Select>
        </Toolbar>
      }
    >
      {!library ? (
        <Skeleton />
      ) : rows.length === 0 ? (
        <State title={q || source ? 'No backdrop matches' : 'No backdrops yet'} description={canAdd && !q ? 'Add the first backdrop picture.' : undefined} />
      ) : (
        <ul className={styles.cards}>
          {rows.map((b) => (
            <li key={b.id} className={`${styles.card} ${b.isActive ? '' : styles.off}`}>
              <span className={`${styles.thumb} ${styles.cover}`}>
                <img src={backdropImageUrl(b)} alt={b.name} loading="lazy" />
              </span>
              <div className={styles.cardBody}>
                <h3 className={styles.cardTitle}>{b.name}</h3>
                <span className={styles.badges}>
                  <Badge variant={b.source === 'Reference' ? 'warn' : 'gold'}>{b.source === 'Reference' ? 'Reference' : 'Own design'}</Badge>
                  {!b.isActive && <Badge variant="neutral">Off</Badge>}
                </span>
                <span className={styles.meta}>
                  {PRICING_LABELS[b.pricing]}
                  {b.rate > 0 ? `: ${formatINR(b.rate)}` : ', priced on the quotation'}
                </span>
                <span className={styles.meta}>
                  {b.repeatWidthMm ? `Repeats every ${formatSize([b.repeatWidthMm, b.repeatHeightMm ?? 0], unit)}` : 'Stretched to the unit'}
                </span>
                {b.tags && <span className={styles.meta}>{b.tags}</span>}
                <span className={styles.meta}>Added by {b.addedBy}, {formatDate(b.addedAtUtc)}</span>
              </div>
              {(canEdit || (canDelete && !b.inUse)) && (
                <div className={styles.cardActions}>
                  {canEdit && <Button size="sm" variant="secondary" icon={<Pencil />} onClick={() => setEditing(b)}>Edit</Button>}
                  {canDelete && !b.inUse && <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${b.name}`} onClick={() => setDeleting(b)} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && library && <BackdropDialog backdrop={editing === 'new' ? null : editing} library={library} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="Only a backdrop that no theme uses can be deleted."
          action="Delete backdrop"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteBackdrop(deleting.id)
            await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
            toast({ tone: 'success', title: `${deleting.name} deleted` })
          }}
        />
      )}
    </LibraryCard>
  )
}

function BackdropDialog({ backdrop, library, onClose }: { backdrop: Backdrop | null; library: DesignLibrary; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const form = useForm<BackdropValues>({
    resolver: zodResolver(backdropSchema),
    defaultValues: {
      name: backdrop?.name ?? '',
      tags: backdrop?.tags ?? '',
      fit: backdrop?.repeatWidthMm ? 'repeat' : 'stretch',
      repeatWidthMm: backdrop?.repeatWidthMm ? String(backdrop.repeatWidthMm) : '',
      repeatHeightMm: backdrop?.repeatHeightMm ? String(backdrop.repeatHeightMm) : '',
      source: backdrop?.source ?? 'Reference',
      sourceLink: backdrop?.sourceLink ?? '',
      pricing: backdrop?.pricing ?? 'PerPiece',
      rate: String(backdrop?.rate ?? '0'),
      hsnCodeId: backdrop?.hsnCodeId ? String(backdrop.hsnCodeId) : '',
      isActive: backdrop?.isActive ?? true,
    },
  })
  const e = form.formState.errors
  const [fit, source] = useWatch({ control: form.control, name: ['fit', 'source'] })

  const previewUrl = useMemo(() => (image ? URL.createObjectURL(image) : null), [image])
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const pick = async (file: File | undefined) => {
    setImageError(null)
    if (!file) return
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setImageError('Choose a JPG, PNG or WebP picture.')
      return
    }

    setImage(await shrink(file, MAX_SIDE))
  }

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    if (!backdrop && !image) {
      setImageError('Choose a picture.')
      return
    }

    const input: BackdropInput = {
      name: v.name.trim(),
      tags: v.tags.trim() || null,
      repeatWidthMm: v.fit === 'repeat' ? Number(v.repeatWidthMm) : null,
      repeatHeightMm: v.fit === 'repeat' ? Number(v.repeatHeightMm) : null,
      source: v.source,
      sourceLink: v.sourceLink.trim() || null,
      pricing: v.pricing,
      rate: Number(v.rate),
      hsnCodeId: v.hsnCodeId ? Number(v.hsnCodeId) : null,
      isActive: v.isActive,
      version: backdrop?.version ?? null,
    }
    try {
      if (!backdrop) await addBackdrop(input, image!)
      else {
        const saved = await updateBackdrop(backdrop.id, input)
        if (image) await replaceBackdropImage(saved.id, image)
      }

      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      toast({ tone: 'success', title: backdrop ? 'Saved' : 'Backdrop added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'backdrop')
      for (const [key, msg] of Object.entries(fields)) {
        if (key === 'image') setImageError(msg)
        else form.setError(key as keyof BackdropValues, { message: msg })
      }
      setProblem(message)
    }
  })

  return (
    <SaveDialog title={backdrop ? `Edit ${backdrop.name}` : 'Add backdrop'} busy={form.formState.isSubmitting} problem={problem} onSave={() => void submit()} onClose={onClose} wide>
      <Field label="Picture" required={!backdrop} hint="JPG, PNG or WebP. Large pictures are made smaller (2048 px) before upload." error={imageError ?? undefined}>
        <span className={styles.stack}>
          {(previewUrl || backdrop) && (
            <span className={styles.preview}>
              <img src={previewUrl ?? backdropImageUrl(backdrop!)} alt="" />
            </span>
          )}
          <span>
            <label className={styles.row}>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className={styles.hiddenInput}
                onChange={(ev) => {
                  void pick(ev.target.files?.[0])
                  ev.target.value = ''
                }}
              />
              <Button variant="secondary" icon={<ImagePlus />} onClick={(ev) => (ev.currentTarget.parentElement?.querySelector('input') as HTMLInputElement | null)?.click()}>
                {backdrop || image ? 'Choose another picture' : 'Choose picture'}
              </Button>
            </label>
          </span>
        </span>
      </Field>
      <div className={styles.grid}>
        <Field label="Name" required error={e.name?.message}>
          <Input maxLength={100} placeholder="Arch, gold line" {...form.register('name')} />
        </Field>
        <Field label="Tags" hint="Words to find it by." error={e.tags?.message}>
          <Input maxLength={200} placeholder="arch, gold, beige" {...form.register('tags')} />
        </Field>
      </div>
      <Field label="Source">
        <ChoiceChips
          aria-label="Source"
          value={source}
          onChange={(s) => form.setValue('source', s, { shouldDirty: true })}
          options={[{ value: 'Reference', label: 'Reference (Pinterest)' }, { value: 'Own', label: 'Own design' }]}
        />
      </Field>
      {source === 'Reference' && <Notice tone="info">Reference pictures are ideas, not Mostrar's own work. Shared links and PDFs will mark them “Design reference”.</Notice>}
      <Field label="Source link" hint="Optional: the Pinterest page the idea came from." error={e.sourceLink?.message}>
        <Input inputMode="url" placeholder="https://www.pinterest.com/pin/…" {...form.register('sourceLink')} />
      </Field>
      <Field label="On the unit">
        <ChoiceChips
          aria-label="On the unit"
          value={fit}
          onChange={(f) => form.setValue('fit', f, { shouldDirty: true })}
          options={[{ value: 'stretch', label: 'Stretch to the unit' }, { value: 'repeat', label: 'Repeat' }]}
        />
      </Field>
      {fit === 'repeat' && (
        <div className={styles.grid}>
          <LengthUnitSelect />
          <LengthField form={form} name="repeatWidthMm" label="Repeat width" asText error={e.repeatWidthMm?.message} />
          <LengthField form={form} name="repeatHeightMm" label="Repeat height" asText error={e.repeatHeightMm?.message} />
        </div>
      )}
      <div className={styles.grid}>
        <Field label="Priced" required>
          <Select {...form.register('pricing')}>
            {Object.entries(PRICING_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>
        </Field>
        <Field label="Default rate" hint="0 = price it on the quotation." error={e.rate?.message}>
          <MoneyInput {...form.register('rate')} />
        </Field>
      </div>
      <HsnField codes={library.options.hsnCodes} current={backdrop?.hsnCodeId ?? null} error={e.hsnCodeId?.message} {...form.register('hsnCodeId')} />
      <Checkbox label="Active" {...form.register('isActive')} />
    </SaveDialog>
  )
}
