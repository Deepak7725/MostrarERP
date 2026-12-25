import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Box, Image, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { Badge, Button, Checkbox, Field, NumberInput, SearchInput, Select, Skeleton, State, Toolbar, useToast } from '../../shared/ui'
import { attachmentUrl } from '../../shared/records/recordsApi'
import { ApiError } from '../../shared/api/http'
import { getProduct, getProducts, productKey, PRODUCTS_KEY } from '../catalogue/productsApi'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import { useLengthUnit } from '../../shared/length/lengthUnit'
import { LibraryCard, SaveDialog } from './LibraryParts'
import { useLibraryRights } from './libraryRights'
import {
  deleteProp, fileSize, getLibrary, getModelFile, LIBRARY_KEY, MAX_MODEL_BYTES, propSize, removeModel, saveProp, uploadModel, type DesignLibrary, type DesignProp,
} from './designLibraryApi'
import { propSchema, type PropValues } from './designSchema'
import { PropViewDialog } from './PropViewDialog'
import styles from './DesignLibrary.module.css'

/**
 * Props (docs/06 §5.1): catalogue sizes that the Site designer places in units, at their real H × L × D from Products.
 * Each has an uploaded .glb model or, until one is made, a grey block of its real size ("Needs 3D model").
 * View 3D (task D.1b) shows the model beside the photo, scaled to the catalogue height.
 */
export function PropsTab({ library }: { library: DesignLibrary | undefined }) {
  const unit = useLengthUnit()
  const { canCreate, canEdit, canDelete } = useLibraryRights()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [typeId, setTypeId] = useState('')
  const [editing, setEditing] = useState<DesignProp | 'new' | null>(null)
  const [deleting, setDeleting] = useState<DesignProp | null>(null)
  const [viewing, setViewing] = useState<DesignProp | null>(null)
  const [busyIds, setBusyIds] = useState<number[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const uploadFor = useRef<DesignProp | null>(null)
  const types = library?.options.propTypes ?? []
  const typeName = (id: number) => types.find((t) => t.id === id)?.name ?? ''
  const q = search.trim().toLowerCase()
  const rows = (library?.props ?? []).filter(
    (p) => (!typeId || String(p.propTypeId) === typeId) && (!q || `${p.productName} ${p.productCode} ${p.variantLabel}`.toLowerCase().includes(q)),
  )

  const upload = async (file: File | undefined) => {
    const prop = uploadFor.current
    if (!file || !prop) return
    if (file.size > MAX_MODEL_BYTES) {
      toast({ tone: 'error', title: `This model is ${fileSize(file.size)}. The largest allowed is 1.5 MB: compress it (meshopt or Draco) or simplify it.` })
      return
    }

    setBusyIds((ids) => [...ids, prop.id])
    try {
      const saved = await uploadModel(prop.id, file)
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      toast({
        tone: saved.sizeWarning ? 'error' : 'success',
        title: saved.sizeWarning ?? `3D model added: ${saved.triangles?.toLocaleString('en-IN')} triangles`,
      })
    } catch (err) {
      const message = err instanceof ApiError ? (err.fieldErrors.file ?? err.message) : 'Could not upload the model. Try again.'
      toast({ tone: 'error', title: message })
    } finally {
      setBusyIds((ids) => ids.filter((id) => id !== prop.id))
    }
  }

  /** The prop as it is on the server now: someone else may have changed it since this page was loaded. */
  const latest = async (id: number) =>
    (await queryClient.fetchQuery({ queryKey: LIBRARY_KEY, queryFn: ({ signal }) => getLibrary(signal), staleTime: 0 })).props.find((p) => p.id === id)

  const unload = async (prop: DesignProp) => {
    setBusyIds((ids) => [...ids, prop.id])
    try {
      const file = await getModelFile((await latest(prop.id)) ?? prop).catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 404) return null // missing on the server: a broken model can still be removed
        throw err
      })
      await removeModel(prop.id)
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      toast({
        tone: 'success',
        title: '3D model removed. The prop shows as a grey block',
        description: file ? undefined : 'Its file was missing on the server, so there is no Undo.',
        action: file ? { label: 'Undo', onClick: () => void putBack(prop, file) } : undefined,
      })
    } catch {
      toast({ tone: 'error', title: 'Could not remove the model. Try again.' })
    } finally {
      setBusyIds((ids) => ids.filter((id) => id !== prop.id))
    }
  }

  const putBack = async (prop: DesignProp, file: File) => {
    setBusyIds((ids) => [...ids, prop.id])
    try {
      const now = await latest(prop.id)
      if (now?.source !== 'PhotoCard') {
        toast({ tone: 'info', title: now ? `${prop.productName} already has a 3D model. It was not changed` : `${prop.productName} is no longer in the props` })
        return
      }
      await uploadModel(prop.id, file)
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      toast({ tone: 'success', title: '3D model is back' })
    } catch (err) {
      toast({
        tone: 'error',
        title: `Could not put back the 3D model of ${prop.productName}`,
        description: err instanceof ApiError ? (err.fieldErrors.file ?? err.message) : undefined,
        action: { label: 'Try again', onClick: () => void putBack(prop, file) },
      })
    } finally {
      setBusyIds((ids) => ids.filter((id) => id !== prop.id))
    }
  }

  return (
    <LibraryCard
      title="3D props"
      description="Catalogue sizes the designer places in units, drawn at their real size from Products. Upload a .glb model from Blender (up to 1.5 MB and 20,000 triangles); until then the prop is a grey block."
      action={canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add prop</Button>}
      toolbar={
        <Toolbar filtersOn={typeId ? 1 : 0}>
          <SearchInput label="Search props" placeholder="Product, code or size" value={search} onChange={setSearch} />
          <Select aria-label="Prop type" value={typeId} onChange={(ev) => setTypeId(ev.target.value)}>
            <option value="">All prop types</option>
            {types.filter((t) => t.isActive).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Toolbar>
      }
    >
      <input
        ref={fileInput}
        type="file"
        accept=".glb,model/gltf-binary"
        className={styles.hiddenInput}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(ev) => {
          void upload(ev.target.files?.[0])
          ev.target.value = ''
        }}
      />
      {!library ? (
        <Skeleton />
      ) : rows.length === 0 ? (
        <State title={q || typeId ? 'No prop matches' : 'No props yet'} description={canCreate && !q ? 'Add a product size as the first prop.' : undefined} />
      ) : (
        <ul className={styles.cards}>
          {rows.map((p) => (
            <li key={p.id} className={`${styles.card} ${p.isActive && p.sizeActive ? '' : styles.off}`}>
              <span className={styles.thumb}>
                {p.photoId ? <img src={attachmentUrl(p.photoId)} alt="" loading="lazy" /> : <Image size={32} aria-hidden="true" />}
              </span>
              <div className={styles.cardBody}>
                <h3 className={styles.cardTitle}>{p.productName}</h3>
                <span className={styles.meta}>{p.productCode} · {p.variantLabel}</span>
                <span className={styles.meta}>{propSize(p, unit) ?? 'Size missing in Products'} (H × L × D)</span>
                <span className={styles.meta}>
                  {typeName(p.propTypeId)}
                  {p.defaultPerUnit ? ` · ${p.defaultPerUnit} per unit` : ''}
                </span>
                <span className={styles.badges}>
                  {p.source === 'PhotoCard' ? (
                    <Badge variant="warn">Needs 3D model</Badge>
                  ) : (
                    <Badge variant="ok">{`3D model · ${fileSize(p.modelBytes ?? 0)} · ${(p.triangles ?? 0).toLocaleString('en-IN')} triangles`}</Badge>
                  )}
                  {p.sizeWarning && <Badge variant="warn">Size check</Badge>}
                  {!p.isActive && <Badge variant="neutral">Off</Badge>}
                  {!p.sizeActive && <Badge variant="neutral">Size switched off</Badge>}
                </span>
              </div>
              <div className={styles.cardActions}>
                <Button size="sm" variant="secondary" icon={<Box />} onClick={() => setViewing(p)}>View 3D</Button>
                {canEdit && (
                    <>
                      <Button size="sm" variant="secondary" icon={<Pencil />} onClick={() => setEditing(p)}>Edit</Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Upload />}
                        loading={busyIds.includes(p.id)}
                        onClick={() => {
                          uploadFor.current = p
                          fileInput.current?.click()
                        }}
                      >
                        {p.source === 'PhotoCard' ? 'Upload .glb' : 'Replace .glb'}
                      </Button>
                      {p.source === 'Uploaded' && (
                        <Button size="sm" variant="ghost" iconOnly icon={<X />} aria-label={`Remove the 3D model of ${p.productName}`} disabled={busyIds.includes(p.id)} onClick={() => void unload(p)} />
                      )}
                    </>
                )}
                {canDelete && <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete prop ${p.productName} ${p.variantLabel}`} onClick={() => setDeleting(p)} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      {viewing && library && <PropViewDialog prop={viewing} library={library} onClose={() => setViewing(null)} />}
      {editing && library && <PropDialog library={library} prop={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete prop ${deleting.productName} (${deleting.variantLabel})?`}
          description="The product stays in Products; only its 3D part is removed."
          action="Delete prop"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteProp(deleting.id)
            await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
            toast({ tone: 'success', title: 'Prop deleted' })
          }}
        />
      )}
    </LibraryCard>
  )
}

function PropDialog({ library, prop, onClose }: { library: DesignLibrary; prop: DesignProp | null; onClose: () => void }) {
  const unit = useLengthUnit()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [productId, setProductId] = useState(prop ? String(prop.productId) : '')
  const form = useForm<PropValues>({
    resolver: zodResolver(propSchema),
    defaultValues: {
      variantId: prop ? String(prop.variantId) : '',
      propTypeId: prop ? String(prop.propTypeId) : '',
      defaultPerUnit: prop?.defaultPerUnit ? String(prop.defaultPerUnit) : '',
      isActive: prop?.isActive ?? true,
    },
  })
  const e = form.formState.errors
  const variantId = useWatch({ control: form.control, name: 'variantId' })
  const params = { sort: 'name', search, categoryId: '', modelId: '', showInactive: false, page: 1, pageSize: 50 }
  const products = useQuery({
    queryKey: [...PRODUCTS_KEY, 'list', params],
    queryFn: ({ signal }) => getProducts(params, signal),
    placeholderData: keepPreviousData,
    enabled: !prop,
  })
  const product = useQuery({
    queryKey: productKey(Number(productId)),
    queryFn: ({ signal }) => getProduct(Number(productId), signal),
    enabled: !prop && productId !== '',
  })
  const taken = new Set(library.props.map((p) => p.variantId))
  const sizes = (product.data?.variants ?? []).filter((v) => v.isActive)
  const chosen = sizes.find((v) => String(v.id) === variantId)

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveProp(prop?.id ?? null, {
        variantId: Number(v.variantId),
        propTypeId: Number(v.propTypeId),
        defaultPerUnit: v.defaultPerUnit ? Number(v.defaultPerUnit) : null,
        isActive: v.isActive,
        version: prop?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
      toast({ tone: 'success', title: prop ? 'Saved' : 'Prop added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'prop')
      for (const [key, msg] of Object.entries(fields)) form.setError(key as keyof PropValues, { message: msg })
      setProblem(message)
    }
  })

  return (
    <SaveDialog
      title={prop ? `Edit prop ${prop.productName}` : 'Add prop'}
      description={prop ? `${prop.productCode} · ${prop.variantLabel} · ${propSize(prop, unit) ?? ''}` : 'Pick a product size. Its height, length and depth come from Products.'}
      busy={form.formState.isSubmitting}
      problem={problem}
      onSave={() => void submit()}
      onClose={onClose}
    >
      {!prop && (
        <>
          <SearchInput label="Search products" placeholder="Code or name" value={search} onChange={setSearch} />
          <Field label="Product" required>
            <Select
              value={productId}
              onChange={(ev) => {
                setProductId(ev.target.value)
                form.setValue('variantId', '')
              }}
            >
              <option value="">{products.isPending ? 'Loading…' : 'Choose…'}</option>
              {products.data?.items.map((p) => <option key={p.id} value={p.id}>{`${p.name} (${p.code})`}</option>)}
            </Select>
          </Field>
          <Field label="Size" required error={e.variantId?.message} hint={chosen ? (propSize({ heightMm: chosen.heightMm, lengthMm: chosen.lengthMm, widthMm: chosen.widthMm }, unit) ?? 'This size has no height, length and depth yet: add them in Products first.') : undefined}>
            <Select disabled={!productId} {...form.register('variantId')}>
              <option value="">Choose…</option>
              {sizes.map((v) => (
                <option key={v.id} value={v.id} disabled={taken.has(v.id)}>
                  {taken.has(v.id) ? `${v.label} (already a prop)` : v.label}
                </option>
              ))}
            </Select>
          </Field>
        </>
      )}
      <div className={styles.grid}>
        <Field label="Prop type" required hint="Change the list in Settings → Lists → Prop types." error={e.propTypeId?.message}>
          <Select {...form.register('propTypeId')}>
            <option value="">Choose…</option>
            {library.options.propTypes.filter((t) => t.isActive || String(t.id) === form.getValues('propTypeId')).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Default per unit" hint="Suggested count when a unit is filled. Optional." error={e.defaultPerUnit?.message}>
          <NumberInput placeholder="48" {...form.register('defaultPerUnit')} />
        </Field>
      </div>
      <Checkbox label="Active" {...form.register('isActive')} />
      {!prop && <p className={styles.meta}>After saving, use “Upload .glb” on the prop's card to add its 3D model.</p>}
    </SaveDialog>
  )
}
