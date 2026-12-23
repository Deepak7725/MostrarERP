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
import { formatINR } from '../../shared/lib/format'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { todayIst } from '../crm/leadsApi'
import { formField } from '../quotations/quotationSchema'
import { saveProblem } from '../settings/saveProblem'
import {
  BILL_OPTIONS_KEY, billKey, createBill, getBill, getBillFromReceipt, getBillOptions, refreshPayables, updateBill, type BillFromReceipt, type SupplierBill, type SupplierBillOptions,
} from './payablesApi'
import { billTotal, lineAmount, linesFromReceipt, newLine, supplierBillSchema, toInput, toValues, type BillLineValues, type SupplierBillValues } from './supplierBillSchema'
import styles from '../quotations/Quotations.module.css'

/** New supplier bill (/supplier-bills/new, or ?grn=ID from a goods receipt) or edit one (/supplier-bills/:id/edit). */
export function SupplierBillFormPage() {
  const { id } = useParams()
  const billId = id ? Number(id) : null
  const [search] = useSearchParams()
  const grnParam = search.get('grn') ?? ''
  const { data: options, isError: optionsFailed } = useQuery({ queryKey: BILL_OPTIONS_KEY, queryFn: ({ signal }) => getBillOptions(signal) })
  const { data: bill, isError: billFailed } = useQuery({ queryKey: billKey(billId ?? 0), queryFn: ({ signal }) => getBill(billId!, signal), enabled: billId !== null })
  const receipt = useQuery({
    queryKey: ['supplier-bills', 'from-receipt', Number(grnParam)],
    queryFn: ({ signal }) => getBillFromReceipt(Number(grnParam), signal),
    enabled: billId === null && grnParam !== '',
  })
  if (optionsFailed || billFailed) return <State kind="error" title="Could not load this bill" description="It may not exist, or you may not have access to it." />
  if (receipt.isError) return <State title="This goods receipt cannot be billed" description="Only a posted goods receipt without a live bill can be billed." />
  if (!options || (billId !== null && !bill) || (grnParam !== '' && billId === null && !receipt.data)) return <PageSkeleton />
  if (bill && !bill.canEdit) return <State title="This bill cannot be changed" description="A bill with a payment on it, or a cancelled bill, is final. Cancel the payment first." />
  return <SupplierBillForm key={bill?.version ?? 'new'} bill={bill ?? null} options={options} start={receipt.data ?? null} />
}

/** The active items, plus the one already chosen even if it was switched off since. */
const active = <T extends { id: number; isActive: boolean }>(items: T[], current: string) => items.filter((i) => i.isActive || String(i.id) === current)

function SupplierBillForm({ bill, options, start }: { bill: SupplierBill | null; options: SupplierBillOptions; start: BillFromReceipt | null }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const defaults = toValues(bill, todayIst())
  const form = useForm<SupplierBillValues>({
    resolver: zodResolver(supplierBillSchema),
    defaultValues: start
      ? {
          ...defaults,
          supplierId: String(start.supplierId),
          goodsReceiptId: String(start.goodsReceiptId),
          billNo: start.supplierInvoiceNo ?? '',
          billDate: start.supplierInvoiceDate ?? defaults.billDate,
          lines: linesFromReceipt(start, options.gstPercents),
        }
      : { ...defaults, lines: defaults.lines.length > 0 ? defaults.lines : [newLine()] },
  })
  const lines = useFieldArray({ control: form.control, name: 'lines' })
  const values = useWatch({ control: form.control })
  const e = form.formState.errors
  const dirty = form.formState.isDirty
  const supplier = options.suppliers.find((s) => String(s.id) === values.supplierId)
  const receipts = options.receipts.filter((r) => String(r.supplierId) === values.supplierId)
  const keepReceipt = bill?.goodsReceiptId && !receipts.some((r) => r.id === bill.goodsReceiptId)
  const fromReceipt = start !== null
  const dueHint = supplier
    ? `Left blank, it is the bill date plus ${supplier.paymentTermsDays ?? 0} days (the supplier's payment terms).`
    : "Left blank, it is the bill date plus the supplier's payment terms."

  async function save(v: SupplierBillValues) {
    setProblem(null)
    try {
      const input = toInput(v, bill?.version ?? null)
      const saved = bill ? await updateBill(bill.id, input) : await createBill(input)
      flushSync(() => form.reset(v)) // the leave guard must see a clean form before we navigate
      queryClient.setQueryData(billKey(saved.id), saved)
      await Promise.all([refreshPayables(queryClient), queryClient.invalidateQueries({ queryKey: BILL_OPTIONS_KEY })])
      toast({ tone: 'success', title: bill ? 'Bill saved' : `Bill ${saved.billNo} saved` })
      void navigate(`/supplier-bills/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'bill')
      form.setError('root.save', { message: message ?? '' }) // not saved: leaving still asks (LeaveGuard)
      const known = new Set(['supplierId', 'billNo', 'billDate', 'dueDate', 'goodsReceiptId', 'notes'])
      const other: string[] = []
      for (const [key, text] of Object.entries(fields)) {
        const field = formField(key)
        if (known.has(field) || /^lines\.\d+\./.test(field)) form.setError(field as keyof SupplierBillValues, { message: text })
        else other.push(text)
      }
      setProblem(message ?? (other.length > 0 ? other.join(' ') : null))
    }
  }

  // Choosing a receipt fills the lines (and the bill number and date when empty); choosing none keeps what is typed.
  const pickReceipt = async (value: string) => {
    if (value === '') return
    setProblem(null)
    try {
      const r = await getBillFromReceipt(Number(value))
      form.setValue('lines', linesFromReceipt(r, options.gstPercents), { shouldDirty: true })
      if (!form.getValues('billNo') && r.supplierInvoiceNo) form.setValue('billNo', r.supplierInvoiceNo, { shouldDirty: true })
      if (r.supplierInvoiceDate) form.setValue('billDate', r.supplierInvoiceDate, { shouldDirty: true })
    } catch (err) {
      form.setValue('goodsReceiptId', '')
      setProblem(saveProblem(err, 'goods receipt').message ?? 'Could not load that goods receipt.')
    }
  }

  return (
    <>
      <Breadcrumbs items={[{ label: 'Supplier bills', to: '/supplier-bills' }, ...(bill ? [{ label: bill.billNo, to: `/supplier-bills/${bill.id}` }] : []), { label: bill ? 'Edit' : 'New bill' }]} />
      <PageHeader title={bill ? `Edit ${bill.billNo}` : 'New supplier bill'} description="Enter the bill as the supplier sent it. GST is worked out for each line when you save." />
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Card>
            <CardHeader title="Bill" />
            <CardBody>
              <div className={styles.formGrid}>
                {fromReceipt ? (
                  <Field label="Supplier" hint="Taken from the goods receipt.">
                    <Input readOnly value={supplier?.name ?? ''} />
                  </Field>
                ) : (
                  <Field label="Supplier" required error={e.supplierId?.message}>
                    <Select {...form.register('supplierId', { onChange: () => form.setValue('goodsReceiptId', '') })}>
                      <option value="">Choose…</option>
                      {active(options.suppliers, values.supplierId ?? '').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  </Field>
                )}
                <Field label="Goods receipt" hint="Optional. Choosing one fills the lines from what was accepted." error={e.goodsReceiptId?.message}>
                  <Select disabled={fromReceipt} {...form.register('goodsReceiptId', { onChange: (ev) => void pickReceipt(ev.target.value) })}>
                    <option value="">No goods receipt</option>
                    {receipts.map((r) => <option key={r.id} value={r.id}>{r.number}</option>)}
                    {fromReceipt && start && !receipts.some((r) => r.id === start.goodsReceiptId) && <option value={start.goodsReceiptId}>{start.number}</option>}
                    {keepReceipt && bill && <option value={bill.goodsReceiptId!}>{bill.goodsReceiptNumber}</option>}
                  </Select>
                </Field>
                <Field label="Supplier's bill no." required error={e.billNo?.message}>
                  <Input {...form.register('billNo')} />
                </Field>
                <Field label="Bill date" required error={e.billDate?.message}>
                  <Input type="date" max={todayIst()} {...form.register('billDate')} />
                </Field>
                <Field label="Due date" hint={dueHint} error={e.dueDate?.message}>
                  <Input type="date" min={values.billDate} {...form.register('dueDate')} />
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
                      <th>Item</th>
                      <th>Qty</th>
                      <th>Rate</th>
                      <th>GST</th>
                      <th className={styles.num}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.fields.map((row, i) => (
                      <LineRow key={row.id} form={form} index={i} rates={options.gstPercents} onRemove={lines.fields.length > 1 ? () => lines.remove(i) : null} />
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={styles.addRow}>
                <Button variant="secondary" icon={<Plus />} onClick={() => lines.append(newLine())}>Add line</Button>
              </div>
              <p className={styles.meta}>About {formatINR(billTotal(values.lines ?? []))} with GST. The saved total can differ by a few paise (rounding) once the server works it out.</p>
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
          dirty={dirty || !bill}
          saving={form.formState.isSubmitting}
          saveLabel={bill ? 'Save' : 'Save bill'}
          summary={<>About <strong>{formatINR(billTotal(values.lines ?? []))}</strong></>}
          onCancel={() => void navigate(bill ? `/supplier-bills/${bill.id}` : '/supplier-bills')}
        />
      </form>
    </>
  )
}

function LineRow({ form, index: i, rates, onRemove }: {
  form: UseFormReturn<SupplierBillValues>
  index: number
  rates: number[]
  onRemove: (() => void) | null
}) {
  const line = useWatch({ control: form.control, name: `lines.${i}` }) as BillLineValues
  const err = form.formState.errors.lines?.[i]
  const label = (text: string) => <span className={styles.cellLabel} aria-hidden="true">{text}</span>
  const amount = lineAmount(line)
  const shown = rates.includes(Number(line.gstPercent)) || line.gstPercent === '' ? rates : [...rates, Number(line.gstPercent)].sort((a, b) => a - b)
  return (
    <tr>
      <td className={styles.wide}>
        <span className={styles.itemText}>
          <Field label={`Line ${i + 1} description`} hideLabel error={err?.description?.message}>
            <Input placeholder="What was bought" {...form.register(`lines.${i}.description`)} />
          </Field>
          <Field label={`Line ${i + 1} HSN`} hideLabel error={err?.hsnCode?.message}>
            <Input placeholder="HSN code (optional)" {...form.register(`lines.${i}.hsnCode`)} />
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
      </td>
      <td>
        {label('Rate')}
        <Field label={`Line ${i + 1} rate`} hideLabel error={err?.rate?.message}>
          <MoneyInput className={styles.mid} {...form.register(`lines.${i}.rate`)} />
        </Field>
      </td>
      <td>
        {label('GST')}
        <Field label={`Line ${i + 1} GST rate`} hideLabel error={err?.gstPercent?.message}>
          <Select {...form.register(`lines.${i}.gstPercent`)}>
            <option value="">Choose…</option>
            {shown.map((r) => <option key={r} value={r}>{r}%</option>)}
          </Select>
        </Field>
      </td>
      <td className={styles.num}>
        {label('Amount')}
        {amount === null ? '—' : formatINR(amount)}
      </td>
    </tr>
  )
}
