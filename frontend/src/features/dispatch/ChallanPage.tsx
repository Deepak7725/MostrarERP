import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { CircleCheck, FileDown, MessageCircle, Pencil, Trash2, Truck } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, Field, Input, KeyValueList, NextStep, Notice, PageHeader, State, StatusSteps,
  Tabs, TabsContent, TabsList, TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { RecordActivity } from '../../shared/records/RecordPanels'
import { recordKey } from '../../shared/records/recordsApi'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { todayIst } from '../crm/leadsApi'
import { JOB_CARDS_KEY } from '../job-cards/jobCardsApi'
import { CheckingOrder } from '../orders/CheckingOrder'
import { OrderNextStep } from '../orders/OrderNextStep'
import { getOrder, orderKey, ORDERS_KEY } from '../orders/ordersApi'
import { whatsAppLink } from '../quotations/quotationsApi'
import { saveProblem } from '../settings/saveProblem'
import styles from '../quotations/Quotations.module.css'
import { challanDone, challanNext } from './challanNext'
import {
  CHALLAN_BADGE, CHALLANS_KEY, challanKey, deleteChallan, deliverChallan, dispatchChallan, downloadChallanPdf, getChallan, getChallanStatuses,
  makeDispatchMessage, statusName, type Challan, type ChallanStatus,
} from './dispatchApi'

const STEPS: ChallanStatus[] = ['Ready', 'Dispatched', 'Delivered']

/** One delivery challan (/dispatch/challans/:id): job cards, boxes, transport; Print, Dispatch, Delivered, WhatsApp, Edit and Delete. */
export function ChallanPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [dialog, setDialog] = useState<'dispatch' | 'deliver' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const canEdit = usePermission(SCREENS.dispatch, 'edit')
  const canSeeOrders = usePermission(SCREENS.orders, 'view')
  const mayResume = usePermission(SCREENS.orders, 'edit')
  const who = useWho()
  const { data: c, isLoadingError: isError } = useQuery({ queryKey: challanKey(id), queryFn: ({ signal }) => getChallan(id, signal) })
  // A held or cancelled order sends nothing.
  const { data: order, isLoading: checkingOrder } = useQuery({
    queryKey: orderKey(c?.orderId ?? 0), queryFn: ({ signal }) => getOrder(c!.orderId, signal), enabled: canSeeOrders && c?.status === 'Ready',
  })
  const { data: statuses } = useQuery({ queryKey: [...CHALLANS_KEY, 'statuses'], queryFn: ({ signal }) => getChallanStatuses(signal) })

  if (isError) return <State kind="error" title="Could not open this challan" description="It may not exist, or you may not have access to it." />
  if (!c) return <PageSkeleton />

  const saved = async (next: Challan, message: string) => {
    queryClient.setQueryData(challanKey(next.id), next)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: CHALLANS_KEY }),
      queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
      queryClient.invalidateQueries({ queryKey: JOB_CARDS_KEY }),
      queryClient.invalidateQueries({ queryKey: recordKey('delivery-challan', next.id) }),
    ])
    toast({ tone: 'success', title: message })
  }

  const print = async () => {
    try {
      await downloadChallanPdf(c.id)
    } catch {
      toast({ tone: 'error', title: 'Could not make the PDF. Try again.' })
    }
  }

  const sendDispatch = async () => {
    setBusy(true)
    try {
      await saved(await dispatchChallan(c.id, c.version), `Challan ${c.number} dispatched`)
      setDialog(null)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'challan').message })
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await deleteChallan(c.id)
      await queryClient.invalidateQueries({ queryKey: CHALLANS_KEY })
      queryClient.removeQueries({ queryKey: challanKey(c.id) })
      toast({ tone: 'success', title: `Challan ${c.number} deleted` })
      void navigate(`/orders/${c.orderId}`)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'challan').message })
      setDialog(null)
    } finally {
      setBusy(false)
    }
  }

  const whatsApp = async () => {
    // Opened before the request so the browser does not block it as a pop-up.
    const tab = window.open('', '_blank')
    try {
      const message = await makeDispatchMessage(c.id)
      const link = message.mobile ? whatsAppLink(message.mobile, message.text) : null
      if (link && tab) tab.location.href = link
      else {
        tab?.close()
        toast({ tone: 'error', title: 'This customer has no usable mobile number', description: 'Add one on the customer page, then try again.' })
      }
      void queryClient.invalidateQueries({ queryKey: recordKey('delivery-challan', c.id) })
    } catch (err) {
      tab?.close()
      toast({ tone: 'error', title: saveProblem(err, 'message').message })
    }
  }

  const done = challanDone(c, order?.status)
  const { state, main } = challanNext(c, order?.status, mayResume, { dispatch: who(SCREENS.dispatch, 'edit'), resume: who(SCREENS.orders, 'edit') })

  const rows: KeyValue[] = [
    { label: 'Order', value: <Link className={styles.link} to={`/orders/${c.orderId}`}>{c.orderNumber}</Link> },
    { label: 'Customer', value: <Link className={styles.link} to={`/customers/${c.customerId}`}>{c.customerName}</Link> },
    { label: 'Deliver to', value: c.deliverTo },
    ...(c.deliveryAddress ? [{ label: 'Address', value: c.deliveryAddress }] : []),
    { label: 'Challan date', value: formatDate(c.challanDate) },
    ...(c.dispatchedOn ? [{ label: 'Dispatched', value: formatDate(c.dispatchedOn) }] : []),
    ...(c.deliveredOn ? [{ label: 'Delivered', value: `${formatDate(c.deliveredOn)} · ${c.receivedBy ?? ''}` }] : []),
  ]
  const transport: KeyValue[] = [
    { label: 'Transporter', value: c.transporter ?? '—' },
    { label: 'Vehicle no.', value: c.vehicleNumber ?? '—', mono: true },
    { label: 'LR no.', value: c.lrNumber ?? '—', mono: true },
    { label: 'Driver', value: c.driverPhone ? <a className={styles.link} href={`tel:+91${c.driverPhone}`}>{c.driverPhone}</a> : '—', mono: true },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Dispatch', to: '/dispatch' }, { label: c.number }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{c.number}</span>
            <Badge variant={CHALLAN_BADGE[c.status]}>{statusName(statuses, c.status)}</Badge>
          </span>
        }
        description={c.customerName}
        actions={
          <>
            {c.canPrint && <Button variant="secondary" icon={<FileDown />} onClick={() => void print()}>Print</Button>}
            {c.status !== 'Ready' && canEdit && <Button variant="secondary" icon={<MessageCircle />} onClick={() => void whatsApp()}>WhatsApp</Button>}
            {c.canDeliver && <Button variant="secondary" icon={<CircleCheck />} onClick={() => setDialog('deliver')}>Mark delivered (optional)</Button>}
            {c.canEditTransport && main !== 'edit' && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/dispatch/challans/${c.id}/edit`)}>Edit</Button>}
            {c.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDialog('delete')}>Delete</Button>}
          </>
        }
      />
      {done !== null ? <OrderNextStep orderId={c.orderId} done={done} /> : checkingOrder ? <CheckingOrder /> : (
        <NextStep
          state={state}
          action={
            main === 'dispatch' ? <Button variant="primary" icon={<Truck />} onClick={() => setDialog('dispatch')}>Dispatch</Button>
              : main === 'edit' ? <Button variant="primary" icon={<Pencil />} onClick={() => void navigate(`/dispatch/challans/${c.id}/edit`)}>Edit challan</Button>
              : main === 'openOrder' && <Button asChild variant="primary"><Link to={`/orders/${c.orderId}`}>Open the order</Link></Button>
          }
        />
      )}
      <StatusSteps label="Challan progress" steps={STEPS.map((s) => statusName(statuses, s))} current={STEPS.indexOf(c.status)} />
      <div className={styles.stack}>
        <DetailLayout
          main={
            <Card>
              <CardBody>
                <Tabs remember="challan" defaultValue="goods">
                  <TabsList aria-label="Challan">
                    <TabsTrigger value="goods">Goods</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                  </TabsList>
                  <TabsContent value="goods">
                    <div className={styles.stack}>
                    <div className={styles.tableWrap}>
                      <table className={styles.lines}>
                        <thead>
                          <tr>
                            <th>Job card</th>
                            <th>What is sent</th>
                          </tr>
                        </thead>
                        <tbody>
                          {c.jobs.map((j) => (
                            <tr key={j.jobCardId}>
                              <td><Link className={styles.link} to={`/job-cards/${j.jobCardId}`}>{j.number}</Link></td>
                              <td>{j.title}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {c.packages.length > 0 && (
                      <div className={styles.tableWrap}>
                        <table className={styles.lines}>
                          <thead>
                            <tr>
                              <th>Box</th>
                              <th>Contents</th>
                            </tr>
                          </thead>
                          <tbody>
                            {c.packages.map((p) => (
                              <tr key={p.boxNumber}>
                                <td className={styles.num}>{p.boxNumber}</td>
                                <td>{p.contents}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    </div>
                  </TabsContent>
                  <TabsContent value="activity">
                    <RecordActivity type="delivery-challan" id={c.id} />
                  </TabsContent>
                </Tabs>
              </CardBody>
            </Card>
          }
          aside={
            <div className={styles.stack}>
              <Card>
                <CardHeader title="Summary" />
                <CardBody>
                  <KeyValueList rows={rows} />
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Transport" />
                <CardBody>
                  <KeyValueList rows={transport} />
                </CardBody>
              </Card>
            </div>
          }
        />
      </div>

      {dialog === 'dispatch' && (
        <Dialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title={`Dispatch ${c.number}?`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>Not yet</Button>
              <Button variant="primary" loading={busy} onClick={() => void sendDispatch()}>Dispatch</Button>
            </>
          }
        >
          <p>
            {c.jobs.length === 1 ? 'Its job card becomes' : `Its ${c.jobs.length} job cards become`} Done and the challan can no longer be deleted.
            The transport details can still be changed until it is delivered.
          </p>
        </Dialog>
      )}
      {dialog === 'deliver' && <DeliverDialog challan={c} onSaved={(next) => saved(next, `Challan ${c.number} delivered`)} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <Dialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title="Delete this challan?"
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>Keep it</Button>
              <Button variant="primary" loading={busy} onClick={() => void remove()}>Delete challan</Button>
            </>
          }
        >
          <p>{c.number} is removed and its job cards can go on another challan. The number is not used again.</p>
        </Dialog>
      )}
    </>
  )
}

function DeliverDialog({ challan, onSaved, onClose }: { challan: Challan; onSaved: (c: Challan) => Promise<void>; onClose: () => void }) {
  const [deliveredOn, setDeliveredOn] = useState(todayIst())
  const [receivedBy, setReceivedBy] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    setErrors({})
    setProblem(null)
    try {
      await onSaved(await deliverChallan(challan.id, deliveredOn, receivedBy.trim(), challan.version))
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'challan')
      setErrors(fields)
      setProblem(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title="Mark delivered"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={saving}>Mark delivered</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field label="Delivered on" required error={errors.deliveredOn}>
          <Input type="date" value={deliveredOn} max={todayIst()} onChange={(e) => setDeliveredOn(e.target.value)} />
        </Field>
        <Field label="Received by" required hint="The name of the person who took the goods." error={errors.receivedBy}>
          <Input maxLength={100} value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  )
}
