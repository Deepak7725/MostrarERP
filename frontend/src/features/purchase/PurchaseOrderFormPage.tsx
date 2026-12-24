import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useFieldArray, useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Plus, Trash2 } from 'lucide-react'
import {
  Breadcrumbs, Button, Card, CardBody, CardHeader, Field, Input, LeaveGuard, MoneyInput, Notice, PageHeader, SaveBar, Select, State, Textarea, useToast,
} from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { todayIst } from '../crm/leadsApi'
import { formField } from '../quotations/quotationSchema'
import { saveProblem } from '../settings/saveProblem'
import { PoTotals } from './PurchaseOrderPage'
import {
  createPurchaseOrder, getPurchaseOrder, getPurchaseOrderOptions, previewPurchaseOrder, PURCHASE_ORDER_OPTIONS_KEY, PURCHASE_ORDERS_KEY, purchaseOrderKey,
  updatePurchaseOrder, type PurchaseOrder, type PurchaseOrderOptions,
} from './purchaseApi'
import { getMaterial, materialKey } from '../materials/materialsApi'
import { lineOf, newLine, purchaseOrderSchema, toInput, toPreview, toValues, type PurchaseOrderValues } from './purchaseOrderSchema'
import styles from '../quotations/Quotations.module.css'

/** New purchase order (/purchase-orders/new) or edit a Draft (/purchase-orders/:id/edit). */
export function PurchaseOrderFormPage() {
  const { id } = useParams()
  const poId = id ? Number(id) : null
  const { data: options, isLoadingError: optionsFailed, isFetchedAfterMount: optionsFresh } = useQuery({ queryKey: PURCHASE_ORDER_OPTIONS_KEY, queryFn: ({ signal }) => getPurchaseOrderOptions(signal) })
  const { data: latest, isLoadingError: poFailed } = useQuery({
    queryKey: purchaseOrderKey(poId ?? 0),
    queryFn: ({ signal }) => getPurchaseOrder(poId!, signal),
    enabled: poId !== null,
  })
  const po = useFormBase(latest, poId)
  const [search] = useSearchParams()
  const materialId = poId === null ? Number(search.get('materialId')) || null : null // "Order this" on a low material (task G.6)
  const supplierId = poId === null ? search.get('supplierId') : null // from the supplier's page
  const material = useQuery({ queryKey: materialKey(materialId ?? 0), queryFn: ({ signal }) => getMaterial(materialId!, signal), enabled: materialId !== null })
  if (optionsFailed || poFailed) return <State kind="error" title="Could not load this purchase order" description="It may not exist, or you may not have access to it." />
  // The first line copies the rate and quantity once, so they must not come from an old copy on this device.
  const waits = ((materialId !== null || supplierId !== null) && !optionsFresh) || (materialId !== null && !material.isFetchedAfterMount)
  if (!options || (poId !== null && !po) || waits) return <PageSkeleton />
  if (!options.canSeeCost) return <State title="You need the “See cost” right" description="Purchase rates are costs. Ask the Owner to switch “See cost” on for your role." />
  if (po && !po.canEdit) return <State title="This purchase order cannot be changed" description="Only a Draft is edited. Cancel it and make a new one." />
  const wanted = options.materials.find((m) => m.id === materialId && m.isActive)
  const first = wanted ? lineOf(wanted, material.data?.reorderQuantity ?? null) : null
  const supplier = options.suppliers.some((s) => String(s.id) === supplierId && s.isActive) ? supplierId : null
  return <PurchaseOrderForm key={po?.version ?? 'new'} po={po ?? null} start={{ ...(supplier && { supplierId: supplier }), ...(first && { lines: [first] }) }} options={options} />
}

/** The active items, plus the one the line already has even if it was switched off since. */
const active = <T extends { id: number; isActive: boolean }>(items: T[], current: string) => items.filter((i) => i.isActive || String(i.id) === current)

function PurchaseOrderForm({ po, start, options }: { po: PurchaseOrder | null; start: Partial<PurchaseOrderValues>; options: PurchaseOrderOptions }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<PurchaseOrderValues>({ resolver: zodResolver(purchaseOrderSchema), defaultValues: { ...toValues(po, options.defaultTerms), ...start } })
  const lines = useFieldArray({ control: form.control, name: 'lines' })
  const values = useWatch({ control: form.control })
  const e = form.formState.errors
  const dirty = form.formState.isDirty

  // Live totals from the server's GST calculator, a moment after typing stops; the last good totals stay while a row is half typed.
  const request = useDebounced(JSON.stringify(toPreview(values)), 400)
  const preview = useQuery({
    queryKey: ['purchase-orders', 'preview', request],
    queryFn: ({ signal }) => previewPurchaseOrder(JSON.parse(request), signal),
    enabled: request !== 'null',
    placeholderData: keepPreviousData,
  })
  const amounts = preview.data && preview.data.lineAmounts.length === (values.lines?.length ?? 0) ? preview.data.lineAmounts : null

  async function save(v: PurchaseOrderValues) {
    setProblem(null)
    try {
      const input = toInput(v, po?.version ?? null)
      const saved = po ? await updatePurchaseOrder(po.id, input) : await createPurchaseOrder(input)
      flushSync(() => form.reset(v)) // the leave guard must see a clean form before we navigate
      queryClient.setQueryData(purchaseOrderKey(saved.id), saved)
      await queryClient.invalidateQueries({ queryKey: PURCHASE_ORDERS_KEY })
      toast({ tone: 'success', title: po ? 'Purchase order saved' : `Purchase order ${saved.number} made` })
      void navigate(`/purchase-orders/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'purchase order')
      form.setError('root.save', { message }) // not saved: leaving still asks (LeaveGuard)
      const known = new Set(['supplierId', 'expectedDate', 'terms', 'notes'])
      for (const [key, text] of Object.entries(fields)) {
        const field = formField(key)
        if (known.has(field) || /^lines\.\d+\./.test(field)) form.setError(field as keyof PurchaseOrderValues, { message: text })
      }
      setProblem(message)
    }
  }

  const pickMaterial = (index: number, materialId: string) => {
    const m = options.materials.find((x) => String(x.id) === materialId)
    if (!m) return
    // The material's usual GST rate, and its last purchase rate as a starting point (only while the rate is still empty).
    if (m.taxRateId) form.setValue(`lines.${index}.taxRateId`, String(m.taxRateId), { shouldDirty: true })
    if (m.lastPurchaseRate != null && !form.getValues(`lines.${index}.rate`)) form.setValue(`lines.${index}.rate`, String(m.lastPurchaseRate), { shouldDirty: true })
  }

  return (
    <>
      <Breadcrumbs
        items={[{ label: 'Purchase orders', to: '/purchase-orders' }, ...(po ? [{ label: po.number, to: `/purchase-orders/${po.id}` }] : []), { label: po ? 'Edit' : 'New purchase order' }]}
      />
      <PageHeader title={po ? `Edit ${po.number}` : 'New purchase order'} description="Choose the supplier and add what you are buying." />
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Card>
            <CardHeader title="Supplier" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Supplier" required hint="Add suppliers under Suppliers. Their state decides CGST + SGST or IGST." error={e.supplierId?.message}>
                  <Select {...form.register('supplierId')}>
                    <option value="">Choose…</option>
                    {active(options.suppliers, values.supplierId ?? '').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
                <Field label="Expected by" hint="Optional." error={e.expectedDate?.message}>
                  <Input type="date" min={po?.poDate ?? todayIst()} {...form.register('expectedDate')} />
                </Field>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Lines" />
            <CardBody>
              {typeof e.lines?.message === 'string' && <Notice tone="bad">{e.lines.message}</Notice>}
              <div className={styles.tableWrap}>
                <table className={styles.lines}>
                  <thead>
                    <tr>
                      <th>Material</th>
                      <th>Qty</th>
                      <th>Rate</th>
                      <th>GST</th>
                      <th className={styles.num}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.fields.map((row, i) => (
                      <LineRow key={row.id} form={form} index={i} options={options} amount={amounts?.[i]} onPick={(id) => pickMaterial(i, id)}
                        onRemove={lines.fields.length > 1 ? () => lines.remove(i) : null} />
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={styles.addRow}>
                <Button variant="secondary" icon={<Plus />} onClick={() => lines.append(newLine())}>Add line</Button>
              </div>
              <div className={styles.bottom}>
                <div />
                {preview.data ? <PoTotals totals={preview.data.totals} /> : <p className={styles.meta}>Totals appear as you fill the lines.</p>}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Terms and notes" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Terms" hint="Printed on the order. Starts from Settings → Templates." className={styles.full} error={e.terms?.message}>
                  <Textarea rows={4} {...form.register('terms')} />
                </Field>
                <Field label="Notes" hint="For your team; not printed." className={styles.full} error={e.notes?.message}>
                  <Textarea rows={2} {...form.register('notes')} />
                </Field>
              </div>
            </CardBody>
          </Card>
        </div>
        <SaveBar
          dirty={dirty || !po}
          saving={form.formState.isSubmitting}
          saveLabel={po ? 'Save' : 'Save purchase order'}
          summary={preview.data ? <>Total <strong>{formatINR(preview.data.totals.grandTotal)}</strong></> : undefined}
          onCancel={() => void navigate(po ? `/purchase-orders/${po.id}` : '/purchase-orders')}
        />
      </form>
    </>
  )
}

function LineRow({ form, index: i, options, amount, onPick, onRemove }: {
  form: UseFormReturn<PurchaseOrderValues>
  index: number
  options: PurchaseOrderOptions
  amount: number | undefined
  onPick: (materialId: string) => void
  onRemove: (() => void) | null
}) {
  const line = useWatch({ control: form.control, name: `lines.${i}` })
  const err = form.formState.errors.lines?.[i]
  const material = options.materials.find((m) => String(m.id) === line.materialId)
  const label = (text: string) => <span className={styles.cellLabel} aria-hidden="true">{text}</span>

  return (
    <tr>
      <td className={styles.wide}>
        <span className={styles.itemText}>
          <Field label={`Line ${i + 1} material`} hideLabel error={err?.materialId?.message}>
            <Select {...form.register(`lines.${i}.materialId`, { onChange: (ev) => onPick(ev.target.value) })}>
              <option value="">Choose material…</option>
              {active(options.materials, line.materialId).map((m) => <option key={m.id} value={m.id}>{m.name} · {m.code}</option>)}
            </Select>
          </Field>
          {onRemove && (
            <span className={styles.lineActions}>
              <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove line ${i + 1}`} onClick={onRemove}>Remove</Button>
            </span>
          )}
        </span>
      </td>
      <td>
        {label('Qty')}
        <Field label={`Line ${i + 1} quantity`} hideLabel error={err?.quantity?.message}>
          <Input inputMode="decimal" className={styles.narrow} {...form.register(`lines.${i}.quantity`)} />
        </Field>
        {material && <span className={styles.meta}>{material.unit}</span>}
      </td>
      <td>
        {label('Rate')}
        <Field label={`Line ${i + 1} rate`} hideLabel error={err?.rate?.message}>
          <MoneyInput className={styles.mid} {...form.register(`lines.${i}.rate`)} />
        </Field>
      </td>
      <td>
        {label('GST')}
        <Field label={`Line ${i + 1} GST`} hideLabel error={err?.taxRateId?.message}>
          <Select className={styles.mid} {...form.register(`lines.${i}.taxRateId`)}>
            <option value="">GST…</option>
            {active(options.taxRates, line.taxRateId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
      </td>
      <td className={styles.num}>
        {label('Amount')}
        {amount === undefined ? '—' : formatINR(amount)}
      </td>
    </tr>
  )
}

/** The value, once it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}
