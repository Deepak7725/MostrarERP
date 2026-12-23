import { useState } from 'react'
import { flushSync } from 'react-dom'
import { useFieldArray, useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Plus, Trash2 } from 'lucide-react'
import {
  Breadcrumbs, Button, Card, CardBody, CardHeader, Field, Input, LeaveGuard, MoneyInput, Notice, PageHeader, SaveBar, Select, State, Textarea, useToast,
} from '../../shared/ui'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { todayIst } from '../crm/leadsApi'
import { formField } from '../quotations/quotationSchema'
import { saveProblem } from '../settings/saveProblem'
import {
  createGoodsReceipt, getGoodsReceipt, getGoodsReceiptOptions, getGoodsReceiptOrder, GOODS_RECEIPT_OPTIONS_KEY, GOODS_RECEIPTS_KEY, goodsReceiptKey,
  updateGoodsReceipt, type GoodsReceipt, type GoodsReceiptOptions,
} from './purchaseApi'
import { goodsReceiptSchema, linesFromOrder, newLine, rejected, toInput, toValues, type GoodsReceiptValues } from './goodsReceiptSchema'
import styles from '../quotations/Quotations.module.css'

/** New goods receipt (/goods-receipts/new, or ?po=ID from a purchase order) or edit a Draft (/goods-receipts/:id/edit). */
export function GoodsReceiptFormPage() {
  const { id } = useParams()
  const grnId = id ? Number(id) : null
  const [search] = useSearchParams()
  const poParam = search.get('po') ?? ''
  const { data: options, isError: optionsFailed } = useQuery({ queryKey: GOODS_RECEIPT_OPTIONS_KEY, queryFn: ({ signal }) => getGoodsReceiptOptions(signal) })
  const { data: grn, isError: grnFailed } = useQuery({
    queryKey: goodsReceiptKey(grnId ?? 0),
    queryFn: ({ signal }) => getGoodsReceipt(grnId!, signal),
    enabled: grnId !== null,
  })
  // Coming from a purchase order: its open lines start the receipt.
  const order = useQuery({
    queryKey: ['goods-receipts', 'order', Number(poParam)],
    queryFn: ({ signal }) => getGoodsReceiptOrder(Number(poParam), signal),
    enabled: grnId === null && poParam !== '',
  })
  if (optionsFailed || grnFailed) return <State kind="error" title="Could not load this goods receipt" description="It may not exist, or you may not have access to it." />
  if (order.isError) return <State title="This purchase order cannot receive goods" description="Goods are received only against an Approved, Sent or Part received order." />
  if (!options || (grnId !== null && !grn) || (poParam !== '' && grnId === null && !order.data)) return <PageSkeleton />
  if (!options.canSeeCost) return <State title="You need the “See cost” right" description="Purchase rates are costs. Ask the Owner to switch “See cost” on for your role." />
  if (grn && !grn.canEdit) return <State title="This goods receipt cannot be changed" description="A posted receipt is final. Correct stock with an adjustment." />
  const start = order.data ? { supplierId: String(order.data.supplierId), lines: linesFromOrder(order.data) } : null
  return <GoodsReceiptForm key={grn?.version ?? 'new'} grn={grn ?? null} options={options} poId={poParam} start={start} />
}

/** The active items, plus the one already chosen even if it was switched off since. */
const active = <T extends { id: number; isActive: boolean }>(items: T[], current: string) => items.filter((i) => i.isActive || String(i.id) === current)

function GoodsReceiptForm({ grn, options, poId, start }: {
  grn: GoodsReceipt | null
  options: GoodsReceiptOptions
  poId: string
  start: { supplierId: string; lines: GoodsReceiptValues['lines'] } | null
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const [loadingOrder, setLoadingOrder] = useState(false)
  const defaults = toValues(grn, todayIst(), poId)
  const form = useForm<GoodsReceiptValues>({
    resolver: zodResolver(goodsReceiptSchema),
    defaultValues: start ? { ...defaults, supplierId: start.supplierId, lines: start.lines } : { ...defaults, lines: defaults.lines.length > 0 ? defaults.lines : [newLine()] },
  })
  const lines = useFieldArray({ control: form.control, name: 'lines' })
  const values = useWatch({ control: form.control })
  const e = form.formState.errors
  const dirty = form.formState.isDirty
  const withOrder = (values.purchaseOrderId ?? '') !== ''

  async function save(v: GoodsReceiptValues) {
    setProblem(null)
    try {
      const input = toInput(v, grn?.version ?? null)
      const saved = grn ? await updateGoodsReceipt(grn.id, input) : await createGoodsReceipt(input)
      flushSync(() => form.reset(v)) // the leave guard must see a clean form before we navigate
      queryClient.setQueryData(goodsReceiptKey(saved.id), saved)
      await queryClient.invalidateQueries({ queryKey: GOODS_RECEIPTS_KEY })
      toast({ tone: 'success', title: grn ? 'Goods receipt saved' : `Goods receipt ${saved.number} saved as a Draft` })
      void navigate(`/goods-receipts/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'goods receipt')
      form.setError('root.save', { message: message ?? '' }) // not saved: leaving still asks (LeaveGuard)
      const known = new Set(['supplierId', 'purchaseOrderId', 'grnDate', 'supplierInvoiceNo', 'supplierInvoiceDate', 'notes'])
      const other: string[] = []
      for (const [key, text] of Object.entries(fields)) {
        const field = formField(key)
        if (known.has(field) || /^lines\.\d+\./.test(field)) form.setError(field as keyof GoodsReceiptValues, { message: text })
        else other.push(text)
      }
      setProblem(message ?? (other.length > 0 ? other.join(' ') : null))
    }
  }

  // Choosing an order fills the supplier and the open lines; choosing "No order" keeps what is typed and frees the lines.
  const pickOrder = async (value: string) => {
    if (value === '') {
      form.setValue('lines', form.getValues('lines').map((l) => ({ ...l, purchaseOrderLineId: '', open: '' })))
      return
    }
    setLoadingOrder(true)
    setProblem(null)
    try {
      const o = await getGoodsReceiptOrder(Number(value))
      form.setValue('supplierId', String(o.supplierId), { shouldDirty: true })
      form.setValue('lines', linesFromOrder(o), { shouldDirty: true })
      if (o.lines.length === 0) setProblem('Everything on this order has already been received.')
    } catch (err) {
      form.setValue('purchaseOrderId', '')
      setProblem(saveProblem(err, 'purchase order').message ?? 'Could not load that purchase order.')
    } finally {
      setLoadingOrder(false)
    }
  }

  const pickMaterial = (index: number, materialId: string) => {
    const m = options.materials.find((x) => String(x.id) === materialId)
    // The last purchase rate is a starting point, only while the rate is still empty.
    if (m?.lastPurchaseRate != null && !form.getValues(`lines.${index}.rate`)) form.setValue(`lines.${index}.rate`, String(m.lastPurchaseRate), { shouldDirty: true })
  }

  return (
    <>
      <Breadcrumbs
        items={[{ label: 'Goods receipts', to: '/goods-receipts' }, ...(grn ? [{ label: grn.number, to: `/goods-receipts/${grn.id}` }] : []), { label: grn ? 'Edit' : 'New goods receipt' }]}
      />
      <PageHeader title={grn ? `Edit ${grn.number}` : 'New goods receipt'} description="Record what arrived. Stock goes up only when you post it." />
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Card>
            <CardHeader title="Delivery" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Purchase order" hint="Choose the order this delivery is against, or leave it as a direct receipt." error={e.purchaseOrderId?.message}>
                  <Select {...form.register('purchaseOrderId', { onChange: (ev) => void pickOrder(ev.target.value) })} aria-busy={loadingOrder}>
                    <option value="">No order (direct receipt)</option>
                    {options.openOrders.map((o) => <option key={o.id} value={o.id}>{o.number} · {o.supplier}</option>)}
                    {grn?.purchaseOrderId && !options.openOrders.some((o) => o.id === grn.purchaseOrderId) && <option value={grn.purchaseOrderId}>{grn.purchaseOrderNumber}</option>}
                  </Select>
                </Field>
                {withOrder ? (
                  <Field label="Supplier" hint="Taken from the purchase order.">
                    <Input readOnly value={options.suppliers.find((s) => String(s.id) === values.supplierId)?.name ?? ''} />
                  </Field>
                ) : (
                  <Field label="Supplier" required error={e.supplierId?.message}>
                    <Select {...form.register('supplierId')}>
                      <option value="">Choose…</option>
                      {active(options.suppliers, values.supplierId ?? '').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  </Field>
                )}
                <Field label="Received on" required error={e.grnDate?.message}>
                  <Input type="date" max={todayIst()} {...form.register('grnDate')} />
                </Field>
                <Field label="Supplier invoice no." hint="Optional." error={e.supplierInvoiceNo?.message}>
                  <Input {...form.register('supplierInvoiceNo')} />
                </Field>
                <Field label="Supplier invoice date" hint="Optional." error={e.supplierInvoiceDate?.message}>
                  <Input type="date" max={values.grnDate || todayIst()} {...form.register('supplierInvoiceDate')} />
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
                      <th>Received</th>
                      <th>Accepted</th>
                      <th className={styles.num}>Rejected</th>
                      <th>Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.fields.map((row, i) => (
                      <LineRow key={row.id} form={form} index={i} options={options} onPick={(m) => pickMaterial(i, m)}
                        onRemove={lines.fields.length > 1 ? () => lines.remove(i) : null} />
                    ))}
                  </tbody>
                </table>
              </div>
              {!withOrder && (
                <div className={styles.addRow}>
                  <Button variant="secondary" icon={<Plus />} onClick={() => lines.append(newLine())}>Add line</Button>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Notes" />
            <CardBody>
              <Field label="Notes" hint="For your team." error={e.notes?.message}>
                <Textarea rows={2} {...form.register('notes')} />
              </Field>
            </CardBody>
          </Card>
        </div>
        <SaveBar
          dirty={dirty || !grn}
          saving={form.formState.isSubmitting}
          saveLabel={grn ? 'Save' : 'Save receipt'}
          onCancel={() => void navigate(grn ? `/goods-receipts/${grn.id}` : '/goods-receipts')}
        />
      </form>
    </>
  )
}

function LineRow({ form, index: i, options, onPick, onRemove }: {
  form: UseFormReturn<GoodsReceiptValues>
  index: number
  options: GoodsReceiptOptions
  onPick: (materialId: string) => void
  onRemove: (() => void) | null
}) {
  const line = useWatch({ control: form.control, name: `lines.${i}` })
  const err = form.formState.errors.lines?.[i]
  const material = options.materials.find((m) => String(m.id) === line.materialId)
  const fromOrder = line.purchaseOrderLineId !== ''
  const label = (text: string) => <span className={styles.cellLabel} aria-hidden="true">{text}</span>
  const rej = rejected(line)

  return (
    <tr>
      <td className={styles.wide}>
        <span className={styles.itemText}>
          {fromOrder ? (
            <>
              <span>{material?.name ?? 'Material'}</span>
              <span className={styles.meta}>{material?.code}{line.open ? ` · ${line.open} ${material?.unit ?? ''} open on the order` : ''}</span>
            </>
          ) : (
            <Field label={`Line ${i + 1} material`} hideLabel error={err?.materialId?.message}>
              <Select {...form.register(`lines.${i}.materialId`, { onChange: (ev) => onPick(ev.target.value) })}>
                <option value="">Choose material…</option>
                {active(options.materials, line.materialId).map((m) => <option key={m.id} value={m.id}>{m.name} · {m.code}</option>)}
              </Select>
            </Field>
          )}
          <Field label={`Line ${i + 1} note`} hideLabel error={err?.note?.message}>
            <Input placeholder="Note, e.g. why some were rejected" {...form.register(`lines.${i}.note`)} />
          </Field>
          {onRemove && (
            <span className={styles.lineActions}>
              <Button variant="ghost" size="sm" icon={<Trash2 />} aria-label={`Remove line ${i + 1}`} onClick={onRemove}>Remove</Button>
            </span>
          )}
        </span>
      </td>
      <td>
        {label('Received')}
        <Field label={`Line ${i + 1} received`} hideLabel error={err?.receivedQuantity?.message}>
          <Input
            inputMode="decimal"
            className={styles.narrow}
            {...form.register(`lines.${i}.receivedQuantity`, {
              // Accepted follows received until the person types an accepted figure of their own.
              onChange: (ev) => {
                if (!form.getFieldState(`lines.${i}.acceptedQuantity`).isDirty) form.setValue(`lines.${i}.acceptedQuantity`, ev.target.value)
              },
            })}
          />
        </Field>
        {material && <span className={styles.meta}>{material.unit}</span>}
      </td>
      <td>
        {label('Accepted')}
        <Field label={`Line ${i + 1} accepted`} hideLabel error={err?.acceptedQuantity?.message}>
          <Input inputMode="decimal" className={styles.narrow} {...form.register(`lines.${i}.acceptedQuantity`)} />
        </Field>
      </td>
      <td className={styles.num}>
        {label('Rejected')}
        {rej === null ? '—' : rej}
      </td>
      <td>
        {label('Rate')}
        <Field label={`Line ${i + 1} rate`} hideLabel error={err?.rate?.message}>
          <MoneyInput className={styles.mid} {...form.register(`lines.${i}.rate`)} />
        </Field>
      </td>
    </tr>
  )
}
