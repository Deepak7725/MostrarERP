import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { Ban, Check, FileDown, PackageCheck, Lock, Mail, MessageCircle, Pencil, Send, Trash2, Undo2 } from 'lucide-react'
import { SCREENS, usePermission } from '../auth/permissions'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, Field, KeyValueList, Notice, PageHeader, StatusSteps, State,
  Tabs, TabsContent, TabsList, TabsTrigger, Textarea, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { recordKey } from '../../shared/records/recordsApi'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import {
  actOnPurchaseOrder, deletePurchaseOrder, downloadPurchaseOrderPdf, getPurchaseOrder, getPurchaseOrderOptions, PO_STATUS_BADGE, poStatusName,
  PURCHASE_ORDER_OPTIONS_KEY, PURCHASE_ORDERS_KEY, purchaseOrderKey, type PurchaseOrder, type PurchaseOrderAction,
} from './purchaseApi'
import { SendPoDialog, type SendChannel } from './SendPoDialog'
import styles from '../quotations/Quotations.module.css'

/** The main steps (spec §8). Pending approval sits under Draft; Cancelled is a side exit shown by the badge. */
const STEPS = ['Draft', 'Approved', 'Sent', 'Received'] as const
const STEP_OF: Record<string, number> = { Draft: 0, PendingApproval: 0, Approved: 1, Sent: 2, PartReceived: 2, Received: 3, Closed: 3 }

/** One purchase order (/purchase-orders/:id): lines, totals, what can be done next, Activity and Files. */
export function PurchaseOrderPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canPdf = usePermission(SCREENS.purchaseOrders, 'print')
  const [asking, setAsking] = useState<'return' | 'cancel' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState<PurchaseOrderAction | 'pdf' | null>(null)
  const [sending, setSending] = useState<SendChannel | null>(null)
  const { data: po, isError } = useQuery({ queryKey: purchaseOrderKey(id), queryFn: ({ signal }) => getPurchaseOrder(id, signal) })
  const { data: options } = useQuery({ queryKey: PURCHASE_ORDER_OPTIONS_KEY, queryFn: ({ signal }) => getPurchaseOrderOptions(signal) })

  if (isError) return <State kind="error" title="Could not open this purchase order" description="It may have been deleted, or you may not have access to it." />
  if (!po || !options) return <PageSkeleton />

  const done = async (saved: PurchaseOrder, message: string) => {
    queryClient.setQueryData(purchaseOrderKey(saved.id), saved)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: PURCHASE_ORDERS_KEY }),
      queryClient.invalidateQueries({ queryKey: recordKey('purchase-order', po.id) }),
    ])
    toast({ tone: 'success', title: message })
  }

  const act = async (action: PurchaseOrderAction, message: (saved: PurchaseOrder) => string) => {
    setBusy(action)
    try {
      const saved = await actOnPurchaseOrder(po.id, action, po.version)
      await done(saved, message(saved))
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'purchase order').message ?? 'Could not do that. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  const pdf = async () => {
    setBusy('pdf')
    try {
      await downloadPurchaseOrderPdf(po.id)
    } catch {
      toast({ tone: 'error', title: 'Could not make the PDF. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  const t = po.totals
  const rows: KeyValue[] = [
    { label: 'Supplier', value: <Link className={styles.link} to={`/suppliers/${po.supplierId}`}>{po.supplier}</Link> },
    { label: 'Date', value: formatDate(po.poDate) },
    { label: 'Expected', value: po.expectedDate ? formatDate(po.expectedDate) : '—' },
    ...(po.approvedBy ? [{ label: 'Approved by', value: `${po.approvedBy}${po.approvedAtUtc ? ` on ${formatDate(po.approvedAtUtc)}` : ''}` }] : []),
    ...(po.sentAtUtc ? [{ label: 'Sent on', value: formatDate(po.sentAtUtc) }] : []),
  ]
  const approvalNote = po.status === 'Draft' && po.canSubmit && po.willWaitForApproval

  return (
    <>
      <Breadcrumbs items={[{ label: 'Purchase orders', to: '/purchase-orders' }, { label: po.number }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{po.number}</span>
            <Badge variant={PO_STATUS_BADGE[po.status]}>{poStatusName(options, po.status)}</Badge>
          </span>
        }
        description={po.supplier}
        actions={
          <>
            {po.canSend && (
              <>
                <Button variant="primary" icon={<MessageCircle />} onClick={() => setSending('whatsapp')}>Send on WhatsApp</Button>
                <Button variant="secondary" icon={<Mail />} onClick={() => setSending('email')}>Email</Button>
              </>
            )}
            {po.canReceive && <Button variant="primary" icon={<PackageCheck />} onClick={() => void navigate(`/goods-receipts/new?po=${po.id}`)}>Receive goods</Button>}
            {po.canClose && <Button variant="secondary" icon={<Lock />} loading={busy === 'close'} onClick={() => void act('close', () => 'Purchase order closed')}>Close order</Button>}
            {po.canSubmit && (
              <Button variant="primary" icon={po.willWaitForApproval ? <Send /> : <Check />} loading={busy === 'submit'}
                onClick={() => void act('submit', (s) => (s.status === 'PendingApproval' ? 'Sent to the Owner for approval' : 'Purchase order approved'))}>
                {po.willWaitForApproval ? 'Send for approval' : 'Approve'}
              </Button>
            )}
            {po.canApprove && (
              <Button variant="primary" icon={<Check />} loading={busy === 'approve'} onClick={() => void act('approve', () => 'Purchase order approved')}>Approve</Button>
            )}
            {po.canReturn && <Button variant="secondary" icon={<Undo2 />} onClick={() => setAsking('return')}>Return</Button>}
            {po.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/purchase-orders/${po.id}/edit`)}>Edit</Button>}
            {canPdf && t && <Button variant="secondary" icon={<FileDown />} loading={busy === 'pdf'} onClick={() => void pdf()}>PDF</Button>}
            {po.canCancel && <Button variant="ghost" icon={<Ban />} onClick={() => setAsking('cancel')}>Cancel order</Button>}
            {po.canSend && <Button variant="ghost" icon={<Send />} loading={busy === 'sent'} onClick={() => void act('sent', () => 'Marked as sent')}>Mark as sent</Button>}
            {po.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDeleting(true)}>Delete</Button>}
          </>
        }
      />
      {po.status !== 'Cancelled' && <StatusSteps label="Purchase order progress" steps={STEPS.map((s) => poStatusName(options, s))} current={STEP_OF[po.status] ?? 0} />}
      <div className={styles.stack}>
        {po.status === 'PendingApproval' && <Notice tone="warn">This order is above the approval limit of the person who made it. {po.canApprove ? 'You can approve it or return it.' : 'It waits for someone with a higher limit.'}</Notice>}
        {approvalNote && <Notice tone="info">The total is above your approval limit, so this goes to the Owner for approval.</Notice>}
        {po.returnedReason && po.status === 'Draft' && <Notice tone="warn">Returned: {po.returnedReason}</Notice>}
        {po.cancelledReason && <Notice tone="bad">Cancelled: {po.cancelledReason}</Notice>}
        <DetailLayout
          main={
            <Card>
              <CardBody>
                <Tabs remember="purchase-order" defaultValue="lines">
                  <TabsList aria-label="Purchase order">
                    <TabsTrigger value="lines">Lines</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                    <TabsTrigger value="files">Files</TabsTrigger>
                  </TabsList>
                  <TabsContent value="lines">
                    <Lines po={po} />
                  </TabsContent>
                  <TabsContent value="activity">
                    <RecordActivity type="purchase-order" id={po.id} />
                  </TabsContent>
                  <TabsContent value="files">
                    <RecordAttachments type="purchase-order" id={po.id} />
                  </TabsContent>
                </Tabs>
              </CardBody>
            </Card>
          }
          aside={
            <div className={styles.stack}>
              <Card>
                <CardHeader title="Details" />
                <CardBody>
                  <KeyValueList rows={rows} />
                </CardBody>
              </Card>
              {po.terms && (
                <Card>
                  <CardHeader title="Terms" />
                  <CardBody>
                    <p className={styles.notes}>{po.terms}</p>
                  </CardBody>
                </Card>
              )}
              {po.notes && (
                <Card>
                  <CardHeader title="Notes" />
                  <CardBody>
                    <p className={styles.notes}>{po.notes}</p>
                  </CardBody>
                </Card>
              )}
            </div>
          }
        />
      </div>
      {asking && (
        <ReasonDialog
          title={asking === 'return' ? 'Return to the maker' : 'Cancel this purchase order'}
          label={asking === 'return' ? 'Why? The person who made it sees this.' : 'Why is it cancelled?'}
          action={asking === 'return' ? 'Return' : 'Cancel order'}
          onClose={() => setAsking(null)}
          onSave={async (reason) => {
            const saved = await actOnPurchaseOrder(po.id, asking, po.version, reason)
            await done(saved, asking === 'return' ? 'Returned to Draft' : 'Purchase order cancelled')
          }}
        />
      )}
      {sending && (
        <SendPoDialog po={po} channel={sending} onClose={() => setSending(null)} onSent={(saved) => done(saved, 'Marked as sent')} />
      )}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${po.number}?`}
          description="Only for an order made by mistake. It disappears from the lists; the audit log keeps it. The number is not used again."
          action="Delete purchase order"
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deletePurchaseOrder(po.id)
            await queryClient.invalidateQueries({ queryKey: PURCHASE_ORDERS_KEY })
            toast({ tone: 'success', title: `${po.number} deleted` })
            void navigate('/purchase-orders')
          }}
        />
      )}
    </>
  )
}

/** The lines and totals as they print (read-only). Rates and amounts come only with See cost. */
function Lines({ po }: { po: PurchaseOrder }) {
  const t = po.totals
  return (
    <div className={styles.stack}>
      <div className={styles.tableWrap}>
        <table className={styles.lines}>
          <thead>
            <tr>
              <th>Material</th>
              <th className={styles.num}>Qty</th>
              {t && <th className={styles.num}>Rate</th>}
              <th className={styles.num}>GST</th>
              {t && <th className={styles.num}>Taxable</th>}
            </tr>
          </thead>
          <tbody>
            {po.lines.map((l, i) => (
              <tr key={i}>
                <td className={styles.wide}>
                  <span className={styles.itemText}>
                    <span>{l.materialName}</span>
                    <span className={styles.meta}>{[l.materialCode, l.hsnCode && `HSN ${l.hsnCode}`].filter(Boolean).join(' · ')}</span>
                  </span>
                </td>
                <td className={styles.num}><span className={styles.cellLabel}>Qty</span>{l.quantity} {l.unit}</td>
                {t && <td className={styles.num}><span className={styles.cellLabel}>Rate</span>{formatINR(l.rate ?? 0)}</td>}
                <td className={styles.num}><span className={styles.cellLabel}>GST</span>{l.gstPercent}%</td>
                {t && <td className={styles.num}><span className={styles.cellLabel}>Taxable</span>{formatINR(l.taxable ?? 0)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {t && (
        <div className={styles.bottom}>
          <div />
          <PoTotals totals={t} />
        </div>
      )}
    </div>
  )
}

/** Taxable, CGST + SGST or IGST, round off, total and the amount in words. */
export function PoTotals({ totals: t }: { totals: NonNullable<PurchaseOrder['totals']> }) {
  return (
    <dl className={styles.totals} aria-label="Totals">
      <dt>Taxable value</dt>
      <dd>{formatINR(t.taxable)}</dd>
      {t.isInterState ? (
        <>
          <dt>IGST</dt>
          <dd>{formatINR(t.igst)}</dd>
        </>
      ) : (
        <>
          <dt>CGST</dt>
          <dd>{formatINR(t.cgst)}</dd>
          <dt>SGST</dt>
          <dd>{formatINR(t.sgst)}</dd>
        </>
      )}
      {t.roundOff !== 0 && (
        <>
          <dt>Round off</dt>
          <dd>{formatINR(t.roundOff)}</dd>
        </>
      )}
      <dt className={styles.grand}>Total</dt>
      <dd className={styles.grand}>{formatINR(t.grandTotal)}</dd>
      <p className={styles.words}>{t.amountInWords}</p>
    </dl>
  )
}

function ReasonDialog({ title, label, action, onClose, onSave }: {
  title: string
  label: string
  action: string
  onClose: () => void
  onSave: (reason: string) => Promise<void>
}) {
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
      const problem = saveProblem(err, 'purchase order')
      setError(problem.fields.reason ?? problem.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button type="submit" variant="primary" loading={busy}>{action}</Button>
        </>
      }
    >
      <Field label={label} required error={error ?? undefined}>
        <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  )
}
