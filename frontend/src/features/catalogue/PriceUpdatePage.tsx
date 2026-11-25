import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { Eye } from 'lucide-react'
import {
  Breadcrumbs, Button, Card, CardBody, CardHeader, DataTable, Field, Input, Notice, PageHeader, Select, State, useToast, type Column,
} from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import { ApiError } from '../../shared/api/http'
import { SCREENS, usePermission } from '../auth/permissions'
import { percentSchema } from './productSchema'
import {
  applyPriceUpdate, getProductOptions, previewPriceUpdate, PRODUCT_OPTIONS_KEY, PRODUCTS_KEY, type PriceChange, type PriceUpdatePreview,
} from './productsApi'
import styles from './Catalogue.module.css'

/**
 * Bulk price update (/products/price-update, task 1.6, spec §4): a % up or down on every size of one category (or all),
 * always previewed first. Sale price only, rounded to the nearest rupee; cost prices never change (decided 26 Nov 2026).
 */
export function PriceUpdatePage() {
  const canEdit = usePermission(SCREENS.products, 'edit')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { data: options } = useQuery({ queryKey: PRODUCT_OPTIONS_KEY, queryFn: ({ signal }) => getProductOptions(signal) })
  const [categoryId, setCategoryId] = useState('')
  const [percent, setPercent] = useState('')
  const [percentError, setPercentError] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ result: PriceUpdatePreview; categoryId: string; percent: number } | null>(null)
  const [busy, setBusy] = useState<'preview' | 'apply' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  if (!canEdit) return <State kind="error" title="You don't have access to this page" description="Ask your Owner." />

  const category = options?.categories.find((c) => String(c.id) === categoryId)?.name

  async function show() {
    const parsed = percentSchema.safeParse(percent)
    setPercentError(parsed.success ? null : parsed.error.issues[0].message)
    setProblem(null)
    setPreview(null)
    if (!parsed.success) return
    setBusy('preview')
    try {
      const value = Number(parsed.data)
      setPreview({ result: await previewPriceUpdate(categoryId ? Number(categoryId) : null, value), categoryId, percent: value })
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : 'Could not work out the new prices. Try again.')
    } finally {
      setBusy(null)
    }
  }

  async function apply() {
    if (!preview) return
    setBusy('apply')
    setProblem(null)
    try {
      const done = await applyPriceUpdate(preview.categoryId ? Number(preview.categoryId) : null, preview.percent, preview.result.total)
      await queryClient.invalidateQueries({ queryKey: PRODUCTS_KEY })
      toast({ tone: 'success', title: `Prices changed on ${done.variants} sizes of ${done.products} products` })
      void navigate('/products')
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : 'Could not change the prices. Try again.')
      setBusy(null)
    }
  }

  const columns: Column<PriceChange>[] = [
    { id: 'product', header: 'Product', primary: true, cell: (r) => <span>{r.name}<br /><span className={styles.meta}>{r.code}</span></span> },
    { id: 'size', header: 'Size', value: (r) => r.label },
    { id: 'old', header: 'Now', align: 'end', cell: (r) => <span className={`${styles.nowrap} ${styles.from}`}>{formatINR(r.oldPrice)}</span> },
    { id: 'new', header: 'New', align: 'end', cell: (r) => <span className={`${styles.nowrap} ${r.newPrice > r.oldPrice ? styles.up : styles.down}`}>{formatINR(r.newPrice)}</span> },
  ]
  const shown = preview?.result
  const sign = preview ? `${preview.percent > 0 ? '+' : ''}${preview.percent}%` : ''

  return (
    <>
      <Breadcrumbs items={[{ label: 'Products', to: '/products' }, { label: 'Update prices' }]} />
      <PageHeader title="Update prices" description="Change sale prices by a percentage. You see every new price before anything is saved." />
      <div className={styles.formCards}>
        <Card>
          <CardHeader title="What to change" />
          <CardBody>
            <form
              className={styles.priceForm}
              noValidate
              onSubmit={(ev) => {
                ev.preventDefault()
                void show()
              }}
            >
              <Field label="Category" hint="Which products.">
                <Select value={categoryId} onChange={(ev) => { setCategoryId(ev.target.value); setPreview(null) }}>
                  <option value="">All categories</option>
                  {options?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="Change by (%)" hint="5 raises, -10 lowers." error={percentError ?? undefined}>
                <Input inputMode="decimal" placeholder="5" value={percent} onChange={(ev) => { setPercent(ev.target.value); setPreview(null) }} />
              </Field>
              <Button type="submit" variant="primary" icon={<Eye />} loading={busy === 'preview'}>Preview</Button>
            </form>
          </CardBody>
        </Card>

        {problem && <Notice tone="bad">{problem}</Notice>}

        {shown && (
          <Card>
            <CardHeader title={`Preview: ${sign} on ${category ?? 'all categories'}`} />
            <CardBody>
              {shown.total === 0 ? (
                <State title="No price would change" description="There are no sizes in this category, or the change rounds to the same rupee." />
              ) : (
                <div className={styles.stack}>
                  <p className={styles.summary}>
                    {shown.total} {shown.total === 1 ? 'size' : 'sizes'} of {shown.products} {shown.products === 1 ? 'product' : 'products'} will change.
                    New prices are rounded to the nearest rupee. Cost prices stay as they are.
                    {shown.rows.length < shown.total && ` Showing the first ${shown.rows.length}.`}
                  </p>
                  <DataTable caption="New prices" columns={columns} data={shown.rows} getRowId={(r) => String(r.variantId)} />
                  <div>
                    <Button variant="primary" loading={busy === 'apply'} onClick={() => void apply()}>
                      Change {shown.total} {shown.total === 1 ? 'price' : 'prices'} by {sign}
                    </Button>
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        )}
      </div>
    </>
  )
}
