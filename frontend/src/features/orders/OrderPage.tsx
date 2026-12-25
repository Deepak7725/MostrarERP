import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { CalendarPlus, CircleCheck, ClipboardList, FileText, IndianRupee, Pause, Pencil, Play, SquareKanban, Truck, Undo2, Wallet, X } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, Checkbox, DetailLayout, Dialog, Field, Input, isFinished, KeyValueList, LineCell, LinesTable, MoreMenu,
  NextStep, Notice, RecordHeader, Select, State, StatusSteps, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, useRememberedTab, useToast,
  type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { stateName } from '../../shared/lib/india'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { SCREENS, usePermission } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { UseCreditDialog } from '../collections/CollectionDialogs'
import { refreshMoney } from '../collections/collectionsApi'
import { MoneySource } from '../collections/MoneySource'
import { useMakeInvoice } from '../invoices/useMakeInvoice'
import { DispatchPanel, InstallationDialog } from '../dispatch/DispatchPanel'
import { FittedDialog } from '../dispatch/FittedDialog'
import { InvoicesPanel } from '../invoices/InvoicesPage'
import { JobCardsPanel } from '../job-cards/JobCardsPanel'
import { JOB_CARDS_KEY } from '../job-cards/jobCardsApi'
import { useStartMaking } from '../job-cards/useStartMaking'
import { ReceiveDialog } from '../receipts/ReceiptDialogs'
import { paiseText } from '../receipts/receiptRules'
import { ReceiptsPanel } from '../receipts/ReceiptsPanel'
import { saveProblem } from '../settings/saveProblem'
import { Totals } from '../quotations/QuotationPage'
import { sizeText } from '../catalogue/productSchema'
import { useLengthUnit } from '../../shared/length/lengthUnit'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'
import { CloseShortDialog } from './CloseShortDialog'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { useOrderRights } from './useOrderRights'
import { advanceDue, orderNext, type OrderStep } from './orderActions'
import {
  actOnOrder, applyOrderCredit, getOrder, getOrderOptions, ORDER_BADGE, ORDER_OPTIONS_KEY, orderKey, orderStatusName, takeOffCredit, updateOrder, type Order, type OrderAction,
  type OrderLine, type OrderOptions, type OrderStatus,
} from './ordersApi'

/** The main steps (process map §2). On hold and Cancelled are side exits shown by the badge. */
const STEPS: OrderStatus[] = ['Confirmed', 'InProduction', 'Ready', 'Dispatched', 'Installed', 'Closed']

const paise = (amount: number) => Number(paiseText(amount))

/** One order (/orders/:id): lines, design, advance, what can be done next, Activity and Attachments. */
export function OrderPage() {
  const id = Number(useParams().id)
  const queryClient = useQueryClient()
  const toast = useToast()
  const [dialog, setDialog] = useState<'edit' | 'cancel' | 'receive' | 'visit' | 'fitted' | 'credit' | 'takeOff' | 'closeShort' | null>(null)
  const [busy, setBusy] = useState<OrderAction | null>(null)
  const canSeeReceipts = usePermission(SCREENS.receipts, 'view')
  const canSeeJobCards = usePermission(SCREENS.jobCards, 'view')
  const canSeeInvoices = usePermission(SCREENS.invoices, 'view')
  const canSeeDispatch = usePermission(SCREENS.dispatch, 'view')
  const mayOnOrder = useOrderRights()
  const canSeeDesigns = usePermission(SCREENS.siteDesigns, 'view')
  const invoice = useMakeInvoice()
  const making = useStartMaking()
  const navigate = useNavigate()
  const { data: o, isLoadingError: isError, error } = useQuery({ queryKey: orderKey(id), queryFn: ({ signal }) => getOrder(id, signal) })
  const { data: options } = useQuery({ queryKey: ORDER_OPTIONS_KEY, queryFn: ({ signal }) => getOrderOptions(signal) })
  const [, rememberTab] = useRememberedTab('order', 'lines')
  const [tabJump, setTabJump] = useState(0) // a new number opens the tabs again on the remembered one

  if (isError) return <RecordError title="Could not open this order" error={error} />
  if (!o || !options) return <PageSkeleton />

  const name = (key: string) => orderStatusName(options, key)
  const step = STEPS.indexOf(o.status)
  const balance = o.leftToReceive

  const done = async (saved: Order, message: string) => {
    queryClient.setQueryData(orderKey(saved.id), saved)
    await Promise.all([
      refreshMoney(queryClient),
      queryClient.invalidateQueries({ queryKey: JOB_CARDS_KEY }),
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

  const credited = paise(o.credits.reduce((sum, c) => sum + c.amount, 0))
  const { jobId, challanId, installationId } = o.progress
  const may = mayOnOrder(o)
  const { state, main, others } = orderNext(o, may, options.doers)
  const oneJob = jobId !== null && canSeeJobCards
  const buttons: Record<OrderStep, { label: string; icon: ReactNode; loading?: boolean; run: () => void }> = {
    resume: { label: 'Resume', icon: <Play />, loading: busy === 'resume', run: () => void act('resume', 'Order resumed') },
    useCredit: { label: 'Use credit', icon: <Wallet />, run: () => setDialog('credit') },
    receive: { label: 'Receive payment', icon: <IndianRupee />, run: () => setDialog('receive') },
    start: { label: 'Start making', icon: <Play />, loading: making.starting, run: () => void making.start(o) },
    jobCard: { label: may.start && o.progress.jobs === 0 ? 'Make in parts' : 'Make job card', icon: <ClipboardList />, run: () => void navigate(`/job-cards/new?orderId=${o.id}`) },
    job: oneJob
      ? { label: 'Open job', icon: <ClipboardList />, run: () => void navigate(`/job-cards/${jobId}`) }
      : { label: 'Open the board', icon: <SquareKanban />, run: () => void navigate('/production') },
    openChallan: { label: 'Open challan', icon: <Truck />, run: () => void navigate(`/dispatch/challans/${challanId}`) },
    fit: { label: 'Fitted', icon: <CircleCheck />, run: () => setDialog('fitted') },
    planVisit: { label: 'Plan installation', icon: <CalendarPlus />, run: () => setDialog('visit') },
    openVisit: { label: 'Open installation', icon: <CalendarPlus />, run: () => void navigate(`/dispatch/installations/${installationId}`) },
    refund: { label: 'Show receipts', icon: <IndianRupee />, run: () => { rememberTab('receipts'); setTabJump(tabJump + 1) } },
    challan: { label: 'New challan', icon: <Truck />, run: () => void navigate(`/dispatch/challans/new?orderId=${o.id}`) },
    invoice: { label: 'Make invoice', icon: <FileText />, loading: invoice.making, run: () => void invoice.make(o.id) },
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
    { label: 'Quotation', value: o.canOpenQuotation ? <Link className={styles.link} to={`/quotations/${o.quotationId}`}>{o.quotationNumber} · v{o.quotationVersion}</Link> : `${o.quotationNumber} · v${o.quotationVersion}` },
    { label: 'Place of supply', value: `${stateName(o.placeOfSupply)} (${o.placeOfSupply})` },
    { label: 'Order date', value: formatDate(o.orderDate) },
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
    ]),
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Orders', to: '/orders' }, { label: o.number }]} />
      <RecordHeader
        title={o.customerName}
        number={o.number}
        badge={<Badge variant={ORDER_BADGE[o.status]}>{name(o.status)}</Badge>}
        facts={[
          { label: 'Total', value: formatINR(o.totals.grandTotal) },
          o.status !== 'Cancelled' && { label: 'Balance', value: formatINR(balance) }, // a cancelled order is owed nothing
          { label: 'Promised', value: <>{formatDate(o.promisedDate)}{o.isLate && <> <Badge variant="bad">Late</Badge></>}</> },
        ]}
        actions={
          <>
            {others.map((key) => stepButton(key, 'secondary'))}
            <MoreMenu
              items={[
                o.canEdit && { label: 'Edit', icon: <Pencil />, onSelect: () => setDialog('edit') },
                o.canHold && { label: 'Hold', icon: <Pause />, disabled: busy !== null, onSelect: () => void act('hold', 'Order put on hold') },
                o.canCloseShort && { label: 'Close with what was sent', icon: <CircleCheck />, onSelect: () => setDialog('closeShort') },
                o.canCancel && { label: 'Cancel order', icon: <X />, onSelect: () => setDialog('cancel') },
              ]}
            />
          </>
        }
      />
      <NextStep
        state={state}
        action={main ? stepButton(main, 'primary') : isFinished(state) && <Button asChild><Link to="/orders">Back to orders</Link></Button>}
      />
      {step >= 0 && <StatusSteps label="Order progress" steps={STEPS.map(name)} current={step} />}
      <div className={styles.stack}>
        {o.status === 'Cancelled' && <Notice tone="bad">Order cancelled: {o.cancelReason}</Notice>}
        {o.shortCloseReason && <Notice tone="info">Closed with what was sent: {o.shortCloseReason}</Notice>}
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
                      <Notice tone="ok" action={canSeeDesigns && o.shopDesign.canOpen && <Button asChild size="sm" variant="secondary"><Link to={`/site-designs/${o.shopDesign.id}`}>Open 3D design</Link></Button>}>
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
                    {o.canOpenQuotation && (!o.shopDesign || o.approvedDesign) && (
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
                  <div className={styles.stack}>
                    <KeyValueList rows={advanceRows} />
                    {o.credits.length > 0 && (
                      <ul className={styles.plainList} aria-label="Customer credit on this order">
                        {o.credits.map((c, i) => (
                          <li key={i} className={styles.sentItem}>
                            <span className={styles.person}>
                              <span>Customer credit from <MoneySource creditNoteId={c.kind === 'CreditNote' ? c.sourceId : null} number={c.number} /></span>
                              {c.used > 0 && <span className={styles.meta}>{formatINR(c.used)} used on its invoice</span>}
                            </span>
                            <span className={styles.num}>{formatINR(c.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {o.canTakeOffCredit && (
                      <div className={styles.lineActions}>
                        <Button size="sm" variant="ghost" icon={<Undo2 />} onClick={() => setDialog('takeOff')}>Take credit off</Button>
                      </div>
                    )}
                  </div>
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
      {dialog === 'receive' && <ReceiveDialog orderId={o.id} orderNumber={o.number} maxAmount={balance} advanceDue={advanceDue(o)} credit={o.creditAvailable} onClose={() => setDialog(null)} />}
      {dialog === 'credit' && (
        <UseCreditDialog
          on={{
            what: 'order', version: o.version, number: o.number, customerName: o.customerName, creditAvailable: o.creditAvailable, left: balance,
            start: advanceDue(o) || undefined,
          }}
          onUse={async (amount, version) => { queryClient.setQueryData(orderKey(o.id), await applyOrderCredit(o.id, amount, version)) }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'takeOff' && <TakeOffDialog order={o} onClose={() => setDialog(null)} onSaved={(saved) => done(saved, 'Credit taken off the order')} />}
      {dialog === 'closeShort' && <CloseShortDialog order={o} onClose={() => setDialog(null)} onSaved={(saved) => done(saved, 'Order closed with what was sent')} />}
      {dialog === 'visit' && <InstallationDialog orderId={o.id} installation={null} onClose={() => setDialog(null)} />}
      {dialog === 'fitted' && <FittedDialog orderId={o.id} installationId={installationId} onClose={() => setDialog(null)} />}
      {dialog === 'cancel' && (
        <CancelDialog
          received={o.ownReceived}
          credited={credited}
          onClose={() => setDialog(null)}
          onSave={async (reason, outcome) => {
            await done(await actOnOrder(o.id, 'cancel', o.version, reason, outcome), 'Order cancelled')
          }}
        />
      )}
    </>
  )
}

/** Gives back the credit no invoice took. The version is the one of the box's opening, so a repeat never takes more. */
function TakeOffDialog({ order: live, onClose, onSaved }: { order: Order; onClose: () => void; onSaved: (saved: Order) => Promise<void> }) {
  const [order] = useState(live)
  const unused = paise(order.credits.reduce((sum, c) => sum + c.amount - c.used, 0))
  return (
    <ConfirmDelete
      title="Take credit off this order?"
      description={`${unused > 0 ? formatINR(unused) : 'The credit'} goes back to ${order.customerName}'s free credit. What an invoice already used stays.`}
      action="Take credit off"
      onClose={onClose}
      onConfirm={async () => onSaved(await takeOffCredit(order.id, order.version))}
    />
  )
}

function LinesView({ order: o }: { order: Order }) {
  const unit = useLengthUnit()
  const row = (l: OrderLine, i: number) => (
    <tr key={`${l.isCharge}-${i}`}>
      <LineCell wide>
        <span className={styles.itemText}>
          <span>{l.description}</span>
          <span className={styles.meta}>{[l.productCode, !l.productCode && sizeText(l, unit), l.finish, l.colour, l.hsnCode && `HSN ${l.hsnCode}`].filter(Boolean).join(' · ')}</span>
        </span>
      </LineCell>
      <LineCell num label="Qty">{l.quantity} {l.unit}</LineCell>
      <LineCell num label="Rate">{formatINR(l.rate)}</LineCell>
      <LineCell num label="Disc">{l.discountPercent ? `${l.discountPercent}%` : '—'}</LineCell>
      <LineCell num label="GST">{l.gstPercent}%</LineCell>
      <LineCell num total label="Taxable">{formatINR(l.taxable)}</LineCell>
    </tr>
  )
  return (
    <div className={styles.stack}>
      <LinesTable caption="Order lines" columns={['Item', { header: 'Qty', num: true }, { header: 'Rate', num: true }, { header: 'Disc', num: true }, { header: 'GST', num: true }, { header: 'Taxable', num: true }]}>
        {[...o.lines, ...o.charges].map(row)}
      </LinesTable>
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

/**
 * Cancelling asks what happens to money received on this order (task 2.1): refund it or keep it as customer credit. `credited`: customer
 * credit set on it goes back by itself (task H.3).
 */
function CancelDialog({ received, credited, onClose, onSave }: { received: number; credited: number; onClose: () => void; onSave: (reason: string, outcome: string | null) => Promise<void> }) {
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
          <Button type="submit" variant="danger" loading={busy}>Cancel order</Button>
        </>
      }
    >
      <div className={styles.stack}>
        <Notice tone="warn">If work has started, the job cards stop where they are. Return unused material on each job card's Materials tab.</Notice>
        {credited > 0 && <Notice tone="info">The {formatINR(credited)} customer credit on this order becomes free credit again.</Notice>}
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
