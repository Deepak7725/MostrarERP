import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { CalendarPlus, CircleCheck, ClipboardList, FileText, IndianRupee, Pause, Pencil, Play, SquareKanban, Truck, X } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, Checkbox, DetailLayout, Dialog, Field, Input, KeyValueList, MoreMenu, NextStep, Notice, PageHeader, Select,
  StatusSteps, State, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, useRememberedTab, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { stateName } from '../../shared/lib/india'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { recordKey } from '../../shared/records/recordsApi'
import { SCREENS, usePermission } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { createInvoice, INVOICES_KEY } from '../invoices/invoicesApi'
import { DispatchPanel, InstallationDialog } from '../dispatch/DispatchPanel'
import { FittedDialog } from '../dispatch/FittedDialog'
import { InvoicesPanel } from '../invoices/InvoicesPage'
import { JobCardsPanel } from '../job-cards/JobCardsPanel'
import { useStartMaking } from '../job-cards/useStartMaking'
import { ReceiveDialog } from '../receipts/ReceiptDialogs'
import { ReceiptsPanel } from '../receipts/ReceiptsPanel'
import { RECEIPTS_KEY } from '../receipts/receiptsApi'
import { saveProblem } from '../settings/saveProblem'
import { Totals } from '../quotations/QuotationPage'
import { sizeText } from '../catalogue/productSchema'
import { useLengthUnit } from '../../shared/length/lengthUnit'
import quotationStyles from '../quotations/Quotations.module.css'
import { advanceDue, orderNext, type OrderStep } from './orderActions'
import {
  actOnOrder, getOrder, getOrderOptions, ORDER_BADGE, ORDER_OPTIONS_KEY, orderKey, orderStatusName, ORDERS_KEY, updateOrder, type Order, type OrderAction,
  type OrderLine, type OrderOptions, type OrderStatus,
} from './ordersApi'

const styles = quotationStyles

/** The main steps (process map §2). On hold and Cancelled are side exits shown by the badge. */
const STEPS: OrderStatus[] = ['Confirmed', 'InProduction', 'Ready', 'Dispatched', 'Installed', 'Closed']

/** One order (/orders/:id): lines, design, advance, what can be done next, Activity and Attachments. */
export function OrderPage() {
  const id = Number(useParams().id)
  const queryClient = useQueryClient()
  const toast = useToast()
  const [dialog, setDialog] = useState<'edit' | 'cancel' | 'receive' | 'visit' | 'fitted' | null>(null)
  const [busy, setBusy] = useState<OrderAction | null>(null)
  const canSeeReceipts = usePermission(SCREENS.receipts, 'view')
  const canReceive = usePermission(SCREENS.receipts, 'create')
  const canSeeJobCards = usePermission(SCREENS.jobCards, 'view')
  const canMakeJobCard = usePermission(SCREENS.jobCards, 'create')
  const canSeeInvoices = usePermission(SCREENS.invoices, 'view')
  const canSeeDispatch = usePermission(SCREENS.dispatch, 'view')
  const canMoveJobs = usePermission(SCREENS.productionBoard, 'edit')
  const canMakeDispatch = usePermission(SCREENS.dispatch, 'create')
  const canEditDispatch = usePermission(SCREENS.dispatch, 'edit')
  const canSeeDesigns = usePermission(SCREENS.siteDesigns, 'view')
  const [invoicing, setInvoicing] = useState(false)
  const making = useStartMaking()
  const navigate = useNavigate()
  const { data: o, isLoadingError: isError } = useQuery({ queryKey: orderKey(id), queryFn: ({ signal }) => getOrder(id, signal) })
  const { data: options } = useQuery({ queryKey: ORDER_OPTIONS_KEY, queryFn: ({ signal }) => getOrderOptions(signal) })
  const [, rememberTab] = useRememberedTab('order', 'lines')
  const [tabJump, setTabJump] = useState(0) // a new number opens the tabs again on the remembered one

  if (isError) return <State kind="error" title="Could not open this order" description="It may not exist, or you may not have access to it." />
  if (!o || !options) return <PageSkeleton />

  const name = (key: string) => orderStatusName(options, key)
  const step = STEPS.indexOf(o.status)
  const balance = o.leftToReceive
  const canTakePayment = canReceive && o.status !== 'Cancelled' && o.status !== 'Closed' && balance > 0
  const canMakeCard = canMakeJobCard && (o.status === 'Confirmed' || o.status === 'InProduction')

  // One card takes 1 to 100 components; any other order goes through the form.
  const canStart = canMakeCard && canMoveJobs && o.lines.length > 0 && o.lines.length <= 100

  const done = async (saved: Order, message: string) => {
    queryClient.setQueryData(orderKey(saved.id), saved)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
      queryClient.invalidateQueries({ queryKey: recordKey('sales-order', o.id) }),
      queryClient.invalidateQueries({ queryKey: RECEIPTS_KEY }),
    ])
    toast({ tone: 'success', title: message })
  }

  const act = async (action: OrderAction, message: string) => {
    if (busy) return
    setBusy(action)
    try {
      await done(await actOnOrder(o.id, action, o.version), message)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'order').message })
    } finally {
      setBusy(null)
    }
  }

  const makeInvoice = async () => {
    setInvoicing(true)
    try {
      const draft = await createInvoice(o.id)
      await queryClient.invalidateQueries({ queryKey: INVOICES_KEY })
      void navigate(`/invoices/${draft.id}`)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'order').message })
    } finally {
      setInvoicing(false)
    }
  }

  const { jobId, challanId, installationId } = o.progress
  const { state, main, others } = orderNext(o, {
    resume: o.canResume, receive: canTakePayment, start: canStart, jobCard: canMakeCard, job: canMoveJobs, challan: canMakeDispatch, openChallan: canEditDispatch, invoice: o.canInvoice,
    fit: canEditDispatch && (installationId !== null || canMakeDispatch), planVisit: canMakeDispatch, openVisit: canEditDispatch, refund: canReceive,
  }, options.doers)
  const oneJob = jobId !== null && canSeeJobCards
  const buttons: Record<OrderStep, { label: string; icon: ReactNode; loading?: boolean; run: () => void }> = {
    resume: { label: 'Resume', icon: <Play />, loading: busy === 'resume', run: () => void act('resume', 'Order resumed') },
    receive: { label: 'Receive payment', icon: <IndianRupee />, run: () => setDialog('receive') },
    start: { label: 'Start making', icon: <Play />, loading: making.starting, run: () => void making.start(o) },
    jobCard: { label: canStart && o.progress.jobs === 0 ? 'Make in parts' : 'Make job card', icon: <ClipboardList />, run: () => void navigate(`/job-cards/new?orderId=${o.id}`) },
    job: oneJob
      ? { label: 'Open job', icon: <ClipboardList />, run: () => void navigate(`/job-cards/${jobId}`) }
      : { label: 'Open the board', icon: <SquareKanban />, run: () => void navigate('/production') },
    openChallan: { label: 'Open challan', icon: <Truck />, run: () => void navigate(`/dispatch/challans/${challanId}`) },
    fit: { label: 'Fitted', icon: <CircleCheck />, run: () => setDialog('fitted') },
    planVisit: { label: 'Plan installation', icon: <CalendarPlus />, run: () => setDialog('visit') },
    openVisit: { label: 'Open installation', icon: <CalendarPlus />, run: () => void navigate(`/dispatch/installations/${installationId}`) },
    refund: { label: 'Show receipts', icon: <IndianRupee />, run: () => { rememberTab('receipts'); setTabJump(tabJump + 1) } },
    challan: { label: 'New challan', icon: <Truck />, run: () => void navigate(`/dispatch/challans/new?orderId=${o.id}`) },
    invoice: { label: 'Make invoice', icon: <FileText />, loading: invoicing, run: () => void makeInvoice() },
  }
  const stepButton = (key: OrderStep, variant: 'primary' | 'secondary') => (
    <Button key={key} variant={variant} icon={buttons[key].icon} loading={buttons[key].loading} onClick={buttons[key].run}>{buttons[key].label}</Button>
  )

  const rows: KeyValue[] = [
    { label: 'Customer', value: <Link className={styles.link} to={`/customers/${o.customerId}`}>{o.customerCode} · {o.customerName}</Link> },
    ...(o.contactName ? [{ label: 'Contact', value: o.contactName }] : []),
    ...(o.mobile ? [{ label: 'Mobile', value: <a className={styles.link} href={`tel:+91${o.mobile}`}>{o.mobile}</a>, mono: true }] : []),
    ...(o.gstin ? [{ label: 'GSTIN', value: o.gstin, mono: true }] : []),
    ...(o.showroom ? [{ label: 'Delivery site', value: o.showroom }] : []),
    { label: 'Quotation', value: <Link className={styles.link} to={`/quotations/${o.quotationId}`}>{o.quotationNumber} · v{o.quotationVersion}</Link> },
    { label: 'Place of supply', value: `${stateName(o.placeOfSupply)} (${o.placeOfSupply})` },
    { label: 'Order date', value: formatDate(o.orderDate) },
    { label: 'Promised delivery', value: <>{formatDate(o.promisedDate)} {o.isLate && <Badge variant="bad">Late</Badge>}</> },
    { label: 'Installation', value: o.installationRequired ? 'Required' : 'Not required' },
    { label: 'Salesperson', value: o.assignedTo ?? '—' },
    { label: 'Made on', value: `${formatDate(o.createdAtUtc)}${o.createdBy ? ` by ${o.createdBy}` : ''}` },
    ...(o.materialCost !== undefined ? [{ label: 'Material cost', value: formatINR(o.materialCost) }] : []),
  ]
  const advanceRows: KeyValue[] = [
    { label: 'Advance required', value: formatINR(o.advanceRequired) },
    { label: 'Advance received', value: formatINR(o.advanceReceived) },
    // A cancelled order is owed nothing (live walk-through, 1 Dec 2026).
    ...(o.status === 'Cancelled' ? [] : [
      { label: 'Still to receive', value: formatINR(advanceDue(o)) },
      { label: 'Balance on order', value: formatINR(balance) },
    ]),
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Orders', to: '/orders' }, { label: o.number }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{o.number}</span>
            <Badge variant={ORDER_BADGE[o.status]}>{name(o.status)}</Badge>
          </span>
        }
        description={o.customerName}
        actions={
          <>
            {others.map((key) => stepButton(key, 'secondary'))}
            <MoreMenu
              items={[
                o.canEdit && { label: 'Edit', icon: <Pencil />, onSelect: () => setDialog('edit') },
                o.canHold && { label: 'Hold', icon: <Pause />, disabled: busy !== null, onSelect: () => void act('hold', 'Order put on hold') },
                o.canCancel && { label: 'Cancel order', icon: <X />, onSelect: () => setDialog('cancel') },
              ]}
            />
          </>
        }
      />
      <NextStep
        state={state}
        action={main ? stepButton(main, 'primary') : state.kind === 'done' && <Button asChild><Link to="/orders">Back to orders</Link></Button>}
      />
      {step >= 0 && <StatusSteps label="Order progress" steps={STEPS.map(name)} current={step} />}
      <div className={styles.stack}>
        {o.status === 'Cancelled' && <Notice tone="bad">Order cancelled: {o.cancelReason}</Notice>}
        <DetailLayout
          main={
            <Card>
              <CardBody>
                <Tabs key={tabJump} remember="order" defaultValue="lines">
                  <TabsList aria-label="Order">
                    <TabsTrigger value="lines">Lines</TabsTrigger>
                    <TabsTrigger value="design">Design</TabsTrigger>
                    {canSeeJobCards && <TabsTrigger value="job-cards">Job cards</TabsTrigger>}
                    {canSeeReceipts && <TabsTrigger value="receipts">Receipts</TabsTrigger>}
                    {canSeeInvoices && <TabsTrigger value="invoices">Invoices</TabsTrigger>}
                    {canSeeDispatch && <TabsTrigger value="dispatch">Dispatch</TabsTrigger>}
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                    <TabsTrigger value="files">Attachments</TabsTrigger>
                  </TabsList>
                  <TabsContent value="lines">
                    <LinesView order={o} />
                  </TabsContent>
                  <TabsContent value="design">
                    {o.shopDesign && (
                      <Notice tone="ok" action={canSeeDesigns && <Button asChild size="sm" variant="secondary"><Link to={`/site-designs/${o.shopDesign.id}`}>Open 3D design</Link></Button>}>
                        3D design {o.shopDesign.number} Rev {o.shopDesign.revision} is what the customer approved.
                      </Notice>
                    )}
                    {o.approvedDesign && (
                      <Notice tone="ok">
                        Design Rev {o.approvedDesign.revision} is approved{o.approvedDesign.approvedBy ? ` by ${o.approvedDesign.approvedBy}` : ''}
                        {o.approvedDesign.approvedOn ? ` on ${formatDate(o.approvedDesign.approvedOn)}` : ''}.
                      </Notice>
                    )}
                    {!o.shopDesign && !o.approvedDesign && <State title="No approved design" description="Design revisions are kept on the quotation." />}
                    {(!o.shopDesign || o.approvedDesign) && (
                      <p className={styles.notes}>
                        <Link className={styles.link} to={`/quotations/${o.quotationId}`}>Open quotation {o.quotationNumber}</Link> to see every design revision.
                      </p>
                    )}
                  </TabsContent>
                  {canSeeJobCards && (
                    <TabsContent value="job-cards">
                      <JobCardsPanel orderId={o.id} />
                    </TabsContent>
                  )}
                  {canSeeReceipts && (
                    <TabsContent value="receipts">
                      <ReceiptsPanel orderId={o.id} />
                    </TabsContent>
                  )}
                  {canSeeInvoices && (
                    <TabsContent value="invoices">
                      <InvoicesPanel orderId={o.id} />
                    </TabsContent>
                  )}
                  {canSeeDispatch && (
                    <TabsContent value="dispatch">
                      <DispatchPanel orderId={o.id} />
                    </TabsContent>
                  )}
                  <TabsContent value="activity">
                    <RecordActivity type="sales-order" id={o.id} />
                  </TabsContent>
                  <TabsContent value="files">
                    <RecordAttachments type="sales-order" id={o.id} />
                  </TabsContent>
                </Tabs>
              </CardBody>
            </Card>
          }
          aside={
            <div className={styles.stack}>
              <Card>
                <CardHeader title="Advance" />
                <CardBody>
                  <KeyValueList rows={advanceRows} />
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Summary" />
                <CardBody>
                  <KeyValueList rows={rows} />
                </CardBody>
              </Card>
              {o.notes && (
                <Card>
                  <CardHeader title="Notes" />
                  <CardBody>
                    <p className={styles.notes}>{o.notes}</p>
                  </CardBody>
                </Card>
              )}
            </div>
          }
        />
      </div>
      {dialog === 'edit' && <EditDialog order={o} options={options} onClose={() => setDialog(null)} onSaved={(saved) => done(saved, 'Order saved')} />}
      {dialog === 'receive' && <ReceiveDialog orderId={o.id} orderNumber={o.number} maxAmount={balance} advanceDue={advanceDue(o)} onClose={() => setDialog(null)} />}
      {dialog === 'visit' && <InstallationDialog orderId={o.id} installation={null} onClose={() => setDialog(null)} />}
      {dialog === 'fitted' && <FittedDialog orderId={o.id} installationId={installationId} onClose={() => setDialog(null)} />}
      {dialog === 'cancel' && (
        <CancelDialog
          received={o.advanceReceived}
          onClose={() => setDialog(null)}
          onSave={async (reason, outcome) => {
            await done(await actOnOrder(o.id, 'cancel', o.version, reason, outcome), 'Order cancelled')
          }}
        />
      )}
    </>
  )
}

function LinesView({ order: o }: { order: Order }) {
  const unit = useLengthUnit()
  const row = (l: OrderLine, i: number) => (
    <tr key={`${l.isCharge}-${i}`}>
      <td className={styles.wide}>
        <span className={styles.itemText}>
          <span>{l.description}</span>
          <span className={styles.meta}>{[l.productCode, !l.productCode && sizeText(l, unit), l.finish, l.colour, l.hsnCode && `HSN ${l.hsnCode}`].filter(Boolean).join(' · ')}</span>
        </span>
      </td>
      <td className={styles.num}><span className={styles.cellLabel}>Qty</span>{l.quantity} {l.unit}</td>
      <td className={styles.num}><span className={styles.cellLabel}>Rate</span>{formatINR(l.rate)}</td>
      <td className={styles.num}><span className={styles.cellLabel}>Disc</span>{l.discountPercent ? `${l.discountPercent}%` : '—'}</td>
      <td className={styles.num}><span className={styles.cellLabel}>GST</span>{l.gstPercent}%</td>
      <td className={styles.num}><span className={styles.cellLabel}>Taxable</span>{formatINR(l.taxable)}</td>
    </tr>
  )
  return (
    <div className={styles.stack}>
      <div className={styles.tableWrap}>
        <table className={styles.lines}>
          <thead>
            <tr>
              <th>Item</th>
              <th className={styles.num}>Qty</th>
              <th className={styles.num}>Rate</th>
              <th className={styles.num}>Disc</th>
              <th className={styles.num}>GST</th>
              <th className={styles.num}>Taxable</th>
            </tr>
          </thead>
          <tbody>{[...o.lines, ...o.charges].map(row)}</tbody>
        </table>
      </div>
      <div className={styles.bottom}>
        <div />
        <Totals totals={{ ...o.totals, highestDiscountPercent: 0 }} />
      </div>
    </div>
  )
}

function EditDialog({ order: live, options, onClose, onSaved }: {
  order: Order
  options: OrderOptions
  onClose: () => void
  onSaved: (saved: Order) => Promise<void>
}) {
  const [order] = useState(live) // as it was when the box opened: a newer copy must not lend its version to these values (task F.48)
  const [promisedDate, setPromisedDate] = useState(order.promisedDate)
  const [installation, setInstallation] = useState(order.installationRequired)
  const [assignedToId, setAssignedToId] = useState(String(order.assignedToId))
  const [notes, setNotes] = useState(order.notes ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const visitMade = order.installationRequired && order.progress.installationId !== null
  const save = async () => {
    setBusy(true)
    try {
      await onSaved(await updateOrder(order.id, {
        promisedDate, installationRequired: installation, assignedToId: options.canAssign ? Number(assignedToId) : null, notes: notes.trim() || null, version: order.version,
      }))
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'order')
      setErrors({ ...problem.fields, form: problem.message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title="Edit order"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>Save</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {errors.form && <Notice tone="bad">{errors.form}</Notice>}
        {!order.canEditAll && <Notice>Work has started, so only the date and the installation can change.</Notice>}
        <Field label="Promised delivery date" required error={errors.promisedDate}>
          <Input type="date" min={order.orderDate} value={promisedDate} onChange={(e) => setPromisedDate(e.target.value)} />
        </Field>
        <Checkbox
          label="Installation required"
          hint={visitMade ? 'Its installation is already planned or done.' : undefined}
          disabled={visitMade}
          checked={installation}
          onChange={(e) => setInstallation(e.target.checked)}
        />
        {order.canEditAll && options.canAssign && (
          <Field label="Salesperson" error={errors.assignedToId}>
            <Select value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
              {options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        )}
        {order.canEditAll && (
          <Field label="Notes" error={errors.notes}>
            <Textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        )}
      </div>
    </Dialog>
  )
}

/** Cancelling asks what happens to money already received (task 2.1): refund it or keep it as customer credit. */
function CancelDialog({ received, onClose, onSave }: { received: number; onClose: () => void; onSave: (reason: string, outcome: string | null) => Promise<void> }) {
  const [reason, setReason] = useState('')
  const [outcome, setOutcome] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [outcomeError, setOutcomeError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setError(null)
    setOutcomeError(null)
    if (!reason.trim()) return setError('Write a short reason.')
    if (received > 0 && !outcome) return setOutcomeError('Choose what happens to the money received.')
    setBusy(true)
    try {
      await onSave(reason.trim(), received > 0 ? outcome : null)
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'order')
      setError(problem.fields.reason ?? problem.message)
      setOutcomeError(problem.fields.receiptsOutcome ?? null)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title="Cancel this order"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Keep order</Button>
          <Button type="submit" variant="primary" loading={busy}>Cancel order</Button>
        </>
      }
    >
      <div className={styles.stack}>
        <Notice tone="warn">If work has started, the job cards stop where they are. Return unused material on each job card's Materials tab.</Notice>
        <Field label="Why is it cancelled?" required error={error ?? undefined}>
          <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {received > 0 && (
          <Field label={`What happens to the ${formatINR(received)} received?`} required error={outcomeError ?? undefined}>
            <Select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              <option value="">Choose…</option>
              <option value="Refund">Refund to the customer</option>
              <option value="Credit">Keep as customer credit</option>
            </Select>
          </Field>
        )}
      </div>
    </Dialog>
  )
}
