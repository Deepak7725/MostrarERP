import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Image } from 'lucide-react'
import { Button, Dialog, Field, Input, Notice, SearchInput, Select, Spinner, State, Toolbar } from '../../shared/ui'
import { useSearchPause } from '../../shared/hooks/useSearchPause'
import { formatINR } from '../../shared/lib/format'
import { attachmentUrl } from '../../shared/records/recordsApi'
import { getProduct, getProductOptions, getProducts, PRODUCT_OPTIONS_KEY, productKey, PRODUCTS_KEY } from '../catalogue/productsApi'
import type { LineValues } from './quotationSchema'
import styles from './Quotations.module.css'
import page from '../../shared/ui/page.module.css'

/**
 * Add a product line (decided 25 Nov 2026): a search box with category filter over the product photos; tap one, then
 * pick the size, finish, colour and quantity. Also opens on an existing row to change those choices.
 */
export function ProductPicker({ line, onPick, onClose }: { line: LineValues | null; onPick: (line: LineValues) => void; onClose: () => void }) {
  const [productId, setProductId] = useState<number | null>(line?.productId ?? null)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const { data: options } = useQuery({ queryKey: PRODUCT_OPTIONS_KEY, queryFn: ({ signal }) => getProductOptions(signal) })
  const params = { sort: 'name', search: useSearchPause(search), categoryId, modelId: '', showInactive: false, page: 1, pageSize: 24 }
  const { data: list, isPending, isLoadingError: isError } = useQuery({
    queryKey: [...PRODUCTS_KEY, 'list', params],
    queryFn: ({ signal }) => getProducts(params, signal),
    placeholderData: keepPreviousData,
    enabled: productId === null,
  })

  return (
    <Dialog open wide onOpenChange={(open) => !open && onClose()} title={line ? 'Change product line' : 'Add product'}>
      {productId === null ? (
        <div className={page.stack}>
          <Toolbar>
            <SearchInput label="Search products" placeholder="Code or name" value={search} onChange={setSearch} />
            <Select aria-label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All categories</option>
              {options?.categories.filter((c) => c.isActive).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the products" />
          ) : isPending ? (
            <div className={styles.loading}><Spinner size={24} label="Loading products" /></div>
          ) : list.items.length === 0 ? (
            <State title="No product matches" description="Change the search, or add a typed line instead." />
          ) : (
            <ul className={styles.pickGrid}>
              {list.items.map((p) => (
                <li key={p.id}>
                  <button type="button" className={styles.pickCard} onClick={() => setProductId(p.id)}>
                    <span className={styles.pickThumb}>
                      {p.mainPhotoId ? <img src={attachmentUrl(p.mainPhotoId)} alt="" loading="lazy" /> : <Image size={28} aria-hidden="true" />}
                    </span>
                    <span className={styles.pickName}>{p.name}</span>
                    <span className={page.meta}>{p.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <ProductChoices
          productId={productId}
          line={line}
          finishes={options?.finishes ?? []}
          colours={options?.colours ?? []}
          onBack={line ? null : () => setProductId(null)}
          onPick={(l) => {
            onPick(l)
            onClose()
          }}
        />
      )}
    </Dialog>
  )
}

function ProductChoices({ productId, line, finishes, colours, onBack, onPick }: {
  productId: number
  line: LineValues | null
  finishes: { id: number; name: string }[]
  colours: { id: number; name: string }[]
  onBack: (() => void) | null
  onPick: (line: LineValues) => void
}) {
  const { data: product, isLoadingError: isError } = useQuery({ queryKey: productKey(productId), queryFn: ({ signal }) => getProduct(productId, signal) })
  const [variantId, setVariantId] = useState(line?.variantId ? String(line.variantId) : '')
  const [finishId, setFinishId] = useState(line?.finishId ?? '')
  const [colourId, setColourId] = useState(line?.colourId ?? '')
  const [quantity, setQuantity] = useState(line?.quantity ?? '1')
  const [error, setError] = useState<string | null>(null)

  if (isError) return <State kind="error" title="Could not load this product" />
  if (!product) return <div className={styles.loading}><Spinner size={24} label="Loading the product" /></div>

  const sizes = product.variants.filter((v) => v.isActive || String(v.id) === variantId)
  const chosen = sizes.find((v) => String(v.id) === variantId) ?? (sizes.length === 1 ? sizes[0] : undefined)
  const finishList = finishes.filter((f) => product.finishIds.includes(f.id) || String(f.id) === finishId)
  const colourList = colours.filter((c) => product.colourIds.includes(c.id) || String(c.id) === colourId)

  const add = () => {
    if (!chosen) return setError('Pick the size.')
    if (!/^\d{1,7}(\.\d{1,3})?$/.test(quantity.trim()) || Number(quantity) <= 0) return setError('Enter a quantity above 0.')
    const keepText = line && line.variantId === chosen.id
    onPick({
      variantId: chosen.id,
      productId: product.id,
      label: `${product.code} · ${chosen.label}`,
      photoId: product.mainPhotoId,
      description: keepText ? line.description : `${product.name}, ${chosen.label}`,
      finishId,
      finish: finishes.find((f) => String(f.id) === finishId)?.name ?? '',
      colourId,
      colour: colours.find((c) => String(c.id) === colourId)?.name ?? '',
      quantity: quantity.trim(),
      unitId: String(product.unitId),
      rate: String(chosen.salePrice),
      discount: line?.discount ?? '',
      taxRateId: String(product.taxRateId),
      hsnCodeId: String(product.hsnCodeId),
      lengthMm: '', widthMm: '', heightMm: '', // a product line takes its size from the product
    })
  }

  return (
    <div className={page.stack}>
      <div className={styles.pickHead}>
        <span className={styles.pickThumbSmall}>
          {product.mainPhotoId ? <img src={attachmentUrl(product.mainPhotoId)} alt="" /> : <Image size={24} aria-hidden="true" />}
        </span>
        <span className={page.person}>
          <strong>{product.name}</strong>
          <span className={page.meta}>{product.code} · {product.unit} · {product.gst}</span>
        </span>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className={page.formGrid}>
        <Field label="Size" required>
          <Select autoFocus value={chosen ? String(chosen.id) : ''} onChange={(e) => setVariantId(e.target.value)}>
            <option value="">Choose…</option>
            {sizes.map((v) => <option key={v.id} value={v.id}>{v.label} · {formatINR(v.salePrice)}</option>)}
          </Select>
        </Field>
        <Field label="Quantity" required>
          <Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </Field>
        <Field label="Finish" hint={finishList.length === 0 ? 'No finishes set for this product.' : undefined}>
          <Select value={finishId} onChange={(e) => setFinishId(e.target.value)} disabled={finishList.length === 0}>
            <option value="">None</option>
            {finishList.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </Select>
        </Field>
        <Field label="Colour" hint={colourList.length === 0 ? 'No colours set for this product.' : undefined}>
          <Select value={colourId} onChange={(e) => setColourId(e.target.value)} disabled={colourList.length === 0}>
            <option value="">None</option>
            {colourList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      </div>
      <div className={styles.dialogActions}>
        {onBack && <Button variant="ghost" icon={<ArrowLeft />} onClick={onBack}>Other product</Button>}
        <Button variant="primary" onClick={add}>{line ? 'Update line' : 'Add line'}</Button>
      </div>
    </div>
  )
}
