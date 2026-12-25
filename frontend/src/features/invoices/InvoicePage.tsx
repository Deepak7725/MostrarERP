import { Fragment, useReducer, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { FileDown, FileMinus, IndianRupee, Send, Trash2, Wallet, X } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, Field, Input, KeyValueList, LeaveGuard, LineCell, LinesTable,
  NextStep, Notice, RecordHeader, SaveBar, Select, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { INDIAN_STATES, stateName } from '../../shared/lib/india'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { recordKey } from '../../shared/records/recordsApi'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { hasUnsavedWork } from '../../shared/lib/unsavedWork'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { todayIst } from '../crm/leadsApi'
import { CheckingOrder } from '../orders/CheckingOrder'
import { OrderNextStep } from '../orders/OrderNextStep'
import { getOrder, orderKey, ORDERS_KEY } from '../orders/ordersApi'
import { formField } from '../quotations/quotationSchema'
import { RECEIPTS_KEY } from '../receipts/receiptsApi'
import { CreditNoteDialog, ReceivePaymentDialog, UseCreditDialog } from '../collections/CollectionDialogs'
import { MoneySource } from '../collections/MoneySource'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import { SettingsText } from '../settings/SettingsText'
import { invoiceNext, missingHsn, sentNote } from './invoiceNext'
import {
  cancelInvoice, deleteInvoice, downloadInvoicePdf, getInvoice, getInvoiceStatuses, INVOICE_BADGE, INVOICE_STATUSES_KEY, invoiceKey, invoiceStatusName, INVOICES_KEY,
  applyCredit, raiseInvoice, updateInvoice, type Invoice, type InvoiceCopy,
} from './invoicesApi'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

// Same rules as the API's validator (Application/Sales/InvoiceContracts.cs). The server also checks what is left to bill.
const qty = /^\d{1,8}(\.\d{1,3})?$/
const invoiceSchema = z.object({
  invoiceDate: z.string().min(1, 'Choose the invoice date.'),
  placeOfSupply: z.string().min(1, 'Choose the place of supply.'),
  lines: z.array(z.object({
    quantity: z.string().trim().refine((v) => qty.test(v), 'Enter 0 or more, like 2 or 1.5.'),
    hsnCode: z.string().trim().max(8, 'Use at most 8 characters.'),
  })),
})
type InvoiceValues = z.infer<typeof invoiceSchema>

const toValues = (inv: Invoice): InvoiceValues => ({
  invoiceDate: inv.invoiceDate,
  placeOfSupply: inv.placeOfSupply,
  lines: inv.lines.map((l) => ({ quantity: String(l.quantity), hsnCode: l.hsnFromOrder ? '' : l.hsnCode ?? '' })),
})

/** One invoice (/invoices/:id). A Draft is edited right here (quantities, HSN, date, place of supply); a raised one is read only. */
export function InvoicePage() {
  const id = Number(useParams().id)
  return <OneInvoice key={id} id={id} /> // another invoice starts clean: no typed quantity or open box comes along
}

function OneInvoice({ id }: { id: number }) {
  const { data: latest, isLoadingError: isError, error } = useQuery({ queryKey: invoiceKey(id), queryFn: ({ signal }) => getInvoice(id, signal) })
  const { data: statuses } = useQuery({ queryKey: INVOICE_STATUSES_KEY, queryFn: ({ signal }) => getInvoiceStatuses(signal) })
  const [dialog, setDialog] = useState<InvoiceDialog | null>(null)
  const [, lookAgain] = useReducer((n: number) => n + 1, 0)
  const inv = useFormBase(latest, id, hasUnsavedWork() || dialog !== null) // an open box holds typing too
  if (isError) return <RecordError title="Could not open this invoice" error={error} />
  if (!inv) return <PageSkeleton />
  return <InvoiceView key={inv.version} inv={inv} dialog={dialog} setDialog={setDialog} onReset={lookAgain} statusName={(k) => invoiceStatusName(statuses, k)} />
}

type InvoiceDialog = 'raise' | 'cancel' | 'delete' | 'print' | 'pay' | 'credit' | 'creditNote'

function InvoiceView({ inv, statusName, dialog, setDialog, onReset }: {
  inv: Invoice
  statusName: (key: string) => string
  dialog: InvoiceDialog | null
  setDialog: (dialog: InvoiceDialog | null) => void
  /** Nothing is typed any more: a newer copy that waited may show. */
  onReset: () => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canPrint = usePermission(SCREENS.invoices, 'print')
  const canSeeOrders = usePermission(SCREENS.orders, 'view')
  const mayResume = usePermission(SCREENS.orders, 'edit')
  const { data: order, isLoading: checkingOrder } = useQuery({ queryKey: orderKey(inv.orderId), queryFn: ({ signal }) => getOrder(inv.orderId, signal), enabled: canSeeOrders && inv.status === 'Draft' })
  const who = useWho()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<InvoiceValues>({ resolver: zodResolver(invoiceSchema), defaultValues: toValues(inv) })
  const dirty = form.formState.isDirty
  const step = invoiceNext(inv, dirty, { raise: who(SCREENS.invoices, 'edit'), receive: who(SCREENS.receipts, 'create'), resume: who(SCREENS.orders, 'edit') }, order?.status, mayResume)
  const title = inv.number ?? 'Draft invoice'
  const free = [...new Set(inv.lines.filter((l) => !l.isCharge && l.quantity > 0 && l.rate === 0).map((l) => l.description))]

  const refresh = async (saved: Invoice | null) => {
    if (saved) queryClient.setQueryData(invoiceKey(saved.id), saved)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: INVOICES_KEY }),
      queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
      queryClient.invalidateQueries({ queryKey: RECEIPTS_KEY }),
      queryClient.invalidateQueries({ queryKey: recordKey('invoice', inv.id) }),
    ])
  }

  async function save(v: InvoiceValues) {
    setProblem(null)
    try {
      const saved = await updateInvoice(inv.id, {
        invoiceDate: v.invoiceDate,
        placeOfSupply: v.placeOfSupply,
        lines: inv.lines.map((l, i) => ({ salesOrderLineId: l.salesOrderLineId, quantity: Number(v.lines[i].quantity), hsnCode: v.lines[i].hsnCode || null })),
        version: inv.version,
      })
      flushSync(() => form.reset(v))
      await refresh(saved)
      toast({ tone: 'success', title: 'Draft saved' })
    } catch (err) {
      const { fields, message } = saveProblem(err, 'invoice')
      for (const [key, text] of Object.entries(fields)) {
        const field = formField(key)
        if (field === 'invoiceDate' || field === 'placeOfSupply' || /^lines\.\d+\.(quantity|hsnCode)$/.test(field)) form.setError(field as keyof InvoiceValues, { message: text })
      }
      setProblem(message)
    }
  }

  const rows: KeyValue[] = [
    { label: 'Customer', value: <Link className={styles.link} to={`/customers/${inv.customerId}`}>{inv.customerName}</Link> },
    ...(inv.customerGstin ? [{ label: 'GSTIN', value: inv.customerGstin, mono: true }] : []),
    { label: 'Order', value: <Link className={styles.link} to={`/orders/${inv.orderId}`}>{inv.orderNumber}</Link> },
    ...(inv.shipTo ? [{ label: 'Ship to', value: inv.shipTo }] : []),
    ...(inv.creditNotes.length > 0 ? [{
      label: inv.creditNotes.length === 1 ? 'Credit note' : 'Credit notes',
      value: <span className={styles.stack}>{inv.creditNotes.map((n) => <span key={n.id}><Link className={styles.link} to={`/credit-notes/${n.id}`}>{n.number}</Link> · <span className={styles.nowrap}>{formatINR(n.amount)}</span></span>)}</span>,
    }] : []),
    ...(inv.canEdit ? [] : [
      { label: 'Invoice date', value: formatDate(inv.invoiceDate) },
      { label: 'Place of supply', value: `${stateName(inv.placeOfSupply)} (${inv.placeOfSupply})` },
    ]),
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Invoices', to: '/invoices' }, { label: title }]} />
      <RecordHeader
        title={inv.customerName}
        number={title}
        badge={<Badge variant={INVOICE_BADGE[inv.status]}>{statusName(inv.status)}</Badge>}
        facts={[
          { label: 'Total', value: formatINR(inv.totals.grandTotal) },
          inv.status !== 'Draft' && inv.status !== 'Cancelled' && { label: 'Balance', value: formatINR(inv.balance) },
          { label: 'Due', value: formatDate(inv.dueDate) },
        ]}
        actions={
          <>
            {inv.canReceivePayment && inv.canUseCredit && <Button variant="secondary" icon={<IndianRupee />} onClick={() => setDialog('pay')}>Receive payment</Button>}
            {inv.canCreditNote && <Button variant="ghost" icon={<FileMinus />} onClick={() => setDialog('creditNote')}>Make credit note</Button>}
            {canPrint && <Button variant="secondary" icon={<FileDown />} onClick={() => setDialog('print')}>PDF</Button>}
            {inv.canCancel && <Button variant="ghost" icon={<X />} onClick={() => setDialog('cancel')}>Cancel invoice</Button>}
            {inv.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDialog('delete')}>Delete draft</Button>}
          </>
        }
      />
      {step.done !== undefined ? <OrderNextStep orderId={inv.orderId} done={step.done} /> : checkingOrder ? <CheckingOrder /> : (
        <NextStep
          state={step.state}
          action={
            step.main === 'raise' ? <Button variant="primary" icon={<Send />} disabled={dirty || !inv.canRaise || missingHsn(inv)} onClick={() => setDialog('raise')}>Raise invoice</Button>
              : step.main === 'credit' ? <Button variant="primary" icon={<Wallet />} onClick={() => setDialog('credit')}>Use credit</Button>
              : step.main === 'pay' ? <Button variant="primary" icon={<IndianRupee />} onClick={() => setDialog('pay')}>Receive payment</Button>
                : step.main === 'openOrder' && <Button asChild variant="primary"><Link to={`/orders/${inv.orderId}`}>Open the order</Link></Button>
          }
        />
      )}
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty} />
        <div className={styles.stack}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          {inv.status === 'Draft' && (
            <Notice tone="info">
              A Draft has no number yet; it gets one when it is raised.
              {inv.advanceAvailable > 0 && ` ${formatINR(inv.advanceAvailable)} advance received on the order is taken off when you raise it.`}
            </Notice>
          )}
          {inv.status === 'Cancelled' && <Notice tone="bad">Cancelled: {inv.cancelReason}</Notice>}
          <DetailLayout
            main={
              <Card>
                <CardBody>
                  <Tabs remember="invoice" defaultValue="lines">
                    <TabsList aria-label="Invoice">
                      <TabsTrigger value="lines">Lines</TabsTrigger>
                      <TabsTrigger value="activity">Activity</TabsTrigger>
                      <TabsTrigger value="files">Files</TabsTrigger>
                    </TabsList>
                    <TabsContent value="lines">
                      <div className={styles.stack}>
                        {inv.canEdit && <Header form={form} />}
                        <Lines inv={inv} form={inv.canEdit ? form : null} />
                      </div>
                    </TabsContent>
                    <TabsContent value="activity"><RecordActivity type="invoice" id={inv.id} /></TabsContent>
                    <TabsContent value="files"><RecordAttachments type="invoice" id={inv.id} /></TabsContent>
                  </Tabs>
                </CardBody>
              </Card>
            }
            aside={
              <div className={styles.stack}>
                <Card>
                  <CardHeader title="Details" />
                  <CardBody><KeyValueList rows={rows} /></CardBody>
                </Card>
                <Card>
                  <CardHeader title="Totals" />
                  <CardBody><Totals inv={inv} /></CardBody>
                </Card>
              </div>
            }
          />
        </div>
        {inv.canEdit && (
          <SaveBar dirty={dirty} saving={form.formState.isSubmitting} saveLabel="Save draft" onCancel={() => { flushSync(() => form.reset()); onReset() }} />
        )}
      </form>

      {dialog === 'raise' && (
        <ConfirmDialog
          title={`Raise this invoice for ${formatINR(inv.totals.grandTotal)}?`}
          action="Raise invoice"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const saved = await raiseInvoice(inv.id, inv.version)
            await refresh(saved)
            toast({ tone: 'success', title: `Invoice ${saved.number} raised` })
          }}
        >
          {free.length > 0 && <Notice tone="warn" title="Billed at ₹0">{free.join(', ')}. Raise it only if you are giving {free.length === 1 ? 'this' : 'these'} free.</Notice>}
          <p>It gets the next invoice number and can no longer be changed. A wrong invoice is cancelled, or credited once it is paid.{inv.advanceAvailable > 0 && ` Up to ${formatINR(inv.advanceAvailable)} advance is taken off.`}</p>
        </ConfirmDialog>
      )}
      {dialog === 'cancel' && (
        <CancelDialog
          inv={inv}
          onClose={() => setDialog(null)}
          onSave={async (reason) => {
            const saved = await cancelInvoice(inv.id, reason, inv.version)
            await refresh(saved)
            toast({ tone: 'success', title: `Invoice ${inv.number} cancelled` })
          }}
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDelete
          title="Delete this draft invoice?"
          description="It has no number yet, so no number is lost. The order's lines are free to bill again."
          action="Delete draft"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await deleteInvoice(inv.id)
            await refresh(null)
            toast({ tone: 'success', title: 'Draft invoice deleted' })
            void navigate(`/orders/${inv.orderId}`)
          }}
        />
      )}
      {dialog === 'print' && <PrintDialog inv={inv} onClose={() => setDialog(null)} />}
      {dialog === 'pay' && <ReceivePaymentDialog customerId={inv.customerId} invoiceId={inv.id} onClose={() => setDialog(null)} />}
      {dialog === 'credit' && (
        <UseCreditDialog
          on={{ what: 'invoice', version: inv.version, number: inv.number ?? '', customerName: inv.customerName, creditAvailable: inv.creditAvailable, left: inv.balance }}
          onUse={async (amount, version) => { queryClient.setQueryData(invoiceKey(inv.id), await applyCredit(inv.id, amount, version)) }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'creditNote' && <CreditNoteDialog inv={inv} onClose={() => setDialog(null)} onDone={(note) => void navigate(`/credit-notes/${note.id}`)} />}
    </>
  )
}

function Header({ form }: { form: UseFormReturn<InvoiceValues> }) {
  const e = form.formState.errors
  return (
    <div className={styles.formGrid}>
      <Field label="Invoice date" required error={e.invoiceDate?.message}>
        <Input type="date" max={todayIst()} {...form.register('invoiceDate')} />
      </Field>
      <Field label="Place of supply" required hint="Same state as yours: CGST + SGST. Another state: IGST." error={e.placeOfSupply?.message}>
        <Select {...form.register('placeOfSupply')}>
          {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
        </Select>
      </Field>
    </div>
  )
}

/** The lines. On a Draft (form given) the quantity and a missing HSN can be typed; amounts update when saved, and Taxable is left to Totals so the item keeps its room. */
function Lines({ inv, form }: { inv: Invoice; form: UseFormReturn<InvoiceValues> | null }) {
  return (
    <LinesTable caption="Invoice lines" columns={['Item', { header: 'Qty', num: !form }, { header: 'Rate', num: true }, ...(form ? [] : [{ header: 'Taxable', num: true }]), { header: 'GST', num: true }, { header: 'Amount', num: true }]}>
      {inv.lines.map((l, i) => {
        const err = form?.formState.errors.lines?.[i]
        const sent = form && sentNote(l, Number(form.watch(`lines.${i}.quantity`)))
        return (
          <tr key={l.salesOrderLineId}>
            <LineCell wide>
              <span className={styles.itemText}>
                <span>{l.description}</span>
                <span className={styles.meta}>
                  {[l.details, (!form || l.hsnFromOrder) && l.hsnCode && `HSN ${l.hsnCode}`, l.discountPercent > 0 ? `${l.discountPercent}% discount` : null, form ? `${l.leftToBill} of ${l.ordered} left to bill` : null, sent?.text].filter(Boolean).join(' · ')}
                </span>
                {sent?.over && <span className={styles.meta} role="status">{sent.over}</span>}
                {form && !l.hsnFromOrder && (
                  <Field label={`Line ${i + 1} HSN/SAC`} hideLabel error={err?.hsnCode?.message}>
                    <Input className={styles.sizeInput} placeholder="HSN/SAC needed" {...form.register(`lines.${i}.hsnCode`)} />
                  </Field>
                )}
              </span>
            </LineCell>
            <LineCell num={!form} label="Qty">
              {form ? (
                <Field label={`Line ${i + 1} quantity`} hideLabel error={err?.quantity?.message}>
                  <Input inputMode="decimal" className={styles.narrow} {...form.register(`lines.${i}.quantity`)} />
                </Field>
              ) : (
                <>{l.quantity} {l.unit}</>
              )}
            </LineCell>
            <LineCell num label="Rate">{formatINR(l.rate)}</LineCell>
            {!form && <LineCell num label="Taxable">{formatINR(l.taxable)}</LineCell>}
            <LineCell num label="GST">{formatINR(l.gst)} <span className={styles.under}>{l.gstPercent}%</span></LineCell>
            <LineCell num total label="Amount">{formatINR(l.amount)}</LineCell>
          </tr>
        )
      })}
    </LinesTable>
  )
}

function Totals({ inv }: { inv: Invoice }) {
  const t = inv.totals
  return (
    <dl className={styles.totals} aria-label="Totals">
      <dt>Taxable value</dt>
      <dd>{formatINR(t.taxable)}</dd>
      {t.isInterState ? (
        <><dt>IGST</dt><dd>{formatINR(t.igst)}</dd></>
      ) : (
        <><dt>CGST</dt><dd>{formatINR(t.cgst)}</dd><dt>SGST</dt><dd>{formatINR(t.sgst)}</dd></>
      )}
      {t.roundOff !== 0 && <><dt>Round off</dt><dd>{formatINR(t.roundOff)}</dd></>}
      <dt className={styles.grand}>Invoice total</dt>
      <dd className={styles.grand}>{formatINR(t.grandTotal)}</dd>
      {inv.advances.map((a, i) => (
        <Fragment key={i}>
          <dt>{a.isCredit ? 'Credit used' : 'Advance'} <MoneySource creditNoteId={a.creditNoteId} number={a.receiptNumber} /></dt>
          <dd>− {formatINR(a.amount)}</dd>
        </Fragment>
      ))}
      {inv.payments.filter((p) => p.amount > 0).map((p) => (
        <Fragment key={`${p.kind}-${p.sourceId}`}>
          <dt>
            {p.kind === 'CreditNote'
              ? 'Credit note' : p.kind === 'Payment' ? 'Paid' : 'Credit used'} <MoneySource creditNoteId={p.kind === 'Payment' ? null : p.sourceId} number={p.number} />
          </dt>
          <dd>− {formatINR(p.amount)}</dd>
        </Fragment>
      ))}
      {inv.status !== 'Draft' && inv.status !== 'Cancelled' && <><dt>Balance due</dt><dd>{formatINR(inv.balance)}</dd></>}
      <p className={styles.words}>{t.amountInWords}</p>
    </dl>
  )
}

function ConfirmDialog({ title, action, children, onClose, onConfirm }: {
  title: string
  action: string
  children: ReactNode
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    try {
      await onConfirm()
      onClose()
    } catch (err) {
      setError(saveProblem(err, 'invoice').message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={title}
      footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button variant="primary" loading={busy} onClick={() => void go()}>{action}</Button></>}>
      {error && <Notice tone="bad"><SettingsText text={error} /></Notice>}
      {children}
    </Dialog>
  )
}

function CancelDialog({ inv, onClose, onSave }: { inv: Invoice; onClose: () => void; onSave: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!reason.trim()) return setError('Write a short reason.')
    setBusy(true)
    try {
      await onSave(reason.trim())
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'invoice')
      setError(problem.fields.reason ?? problem.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog onSubmit={() => void save()} open onOpenChange={(open) => !open && onClose()} title={`Cancel invoice ${inv.number}?`}
      footer={<><Button variant="ghost" onClick={onClose}>Keep invoice</Button><Button type="submit" variant="danger" loading={busy}>Cancel invoice</Button></>}>
      <p>The number stays used and the invoice stays in the list as Cancelled.{inv.advanceAdjusted > 0 && ` The ${formatINR(inv.advanceAdjusted)} advance goes back to the order.`}</p>
      <Field label="Reason" required error={error ?? undefined}>
        <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  )
}

const COPIES: { copy: InvoiceCopy; label: string; hint: string }[] = [
  { copy: 'original', label: 'Original', hint: 'For the customer' },
  { copy: 'duplicate', label: 'Duplicate', hint: 'For the transporter' },
  { copy: 'triplicate', label: 'Triplicate', hint: 'For our file' },
]

function PrintDialog({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState<InvoiceCopy | null>(null)
  const get = async (copy: InvoiceCopy) => {
    setBusy(copy)
    try {
      await downloadInvoicePdf(inv.id, copy)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'invoice').message })
    } finally {
      setBusy(null)
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title="Invoice PDF" footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <p>Choose the copy. Each prints its own words at the top right.{inv.status === 'Draft' && ' A Draft prints with a DRAFT mark.'}</p>
      <div className={styles.stack}>
        {COPIES.map((c) => (
          <Button key={c.copy} variant="secondary" icon={<FileDown />} loading={busy === c.copy} onClick={() => void get(c.copy)}>
            {c.label} · {c.hint}
          </Button>
        ))}
      </div>
    </Dialog>
  )
}
