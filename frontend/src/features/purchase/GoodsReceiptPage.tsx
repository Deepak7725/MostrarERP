import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { PackageCheck, Pencil, Receipt, Trash2 } from 'lucide-react'
import { isSwitchedOff, SCREENS, usePermission, usePermissions, useWho } from '../auth/permissions'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Dialog, KeyValueList, NextStep, Notice, PageHeader, State,
  Tabs, TabsContent, TabsList, TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { recordKey } from '../../shared/records/recordsApi'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import {
  deleteGoodsReceipt, getGoodsReceipt, GOODS_RECEIPTS_KEY, goodsReceiptKey, GRN_STATUS_BADGE, postGoodsReceipt, PURCHASE_ORDERS_KEY, type GoodsReceipt,
} from './purchaseApi'
import { goodsReceiptNext } from './purchaseNext'
import { MATERIALS_KEY } from '../materials/materialsApi'
import styles from '../quotations/Quotations.module.css'

/** One goods receipt (/goods-receipts/:id): lines, Post, Activity and Files. */
export function GoodsReceiptPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canSeeLines = usePermission(SCREENS.goodsReceipts, 'view')
  const canBill = usePermission(SCREENS.supplierBills, 'create')
  const billsOff = isSwitchedOff(usePermissions().data, [SCREENS.supplierBills])
  const canSeeCost = usePermissions().data?.canSeeCost ?? false // the receipt form needs it
  const who = useWho()
  const [posting, setPosting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { data: grn, isLoadingError: isError } = useQuery({ queryKey: goodsReceiptKey(id), queryFn: ({ signal }) => getGoodsReceipt(id, signal) })

  if (isError) return <State kind="error" title="Could not open this goods receipt" description="It may have been deleted, or you may not have access to it." />
  if (!grn || !canSeeLines) return <PageSkeleton />

  const rows: KeyValue[] = [
    { label: 'Supplier', value: <Link className={styles.link} to={`/suppliers/${grn.supplierId}`}>{grn.supplier}</Link> },
    { label: 'Purchase order', value: grn.purchaseOrderId ? <Link className={styles.link} to={`/purchase-orders/${grn.purchaseOrderId}`}>{grn.purchaseOrderNumber}</Link> : 'Direct (no order)' },
    { label: 'Date', value: formatDate(grn.grnDate) },
    { label: 'Supplier invoice', value: grn.supplierInvoiceNo ? `${grn.supplierInvoiceNo}${grn.supplierInvoiceDate ? ` · ${formatDate(grn.supplierInvoiceDate)}` : ''}` : '—' },
  ]
  const { state, main } = goodsReceiptNext({ ...grn, canEdit: grn.canEdit && canSeeCost }, { bill: canBill, billsOff }, {
    post: grn.canEdit ? 'the Owner' : who(SCREENS.goodsReceipts, 'edit'), bill: who(SCREENS.supplierBills, 'create'), delete: who(SCREENS.goodsReceipts, 'delete'),
  })
  const edit = () => void navigate(`/goods-receipts/${grn.id}/edit`)
  const rejectedTotal = grn.lines.some((l) => l.rejectedQuantity > 0)

  return (
    <>
      <Breadcrumbs items={[{ label: 'Goods receipts', to: '/goods-receipts' }, { label: grn.number }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{grn.number}</span>
            <Badge variant={GRN_STATUS_BADGE[grn.status]}>{grn.status}</Badge>
          </span>
        }
        description={grn.supplier}
        actions={
          <>
            {main !== 'edit' && grn.canEdit && canSeeCost && <Button variant="secondary" icon={<Pencil />} onClick={edit}>Edit</Button>}
            {main !== 'delete' && grn.canDelete && <Button variant="ghost" icon={<Trash2 />} onClick={() => setDeleting(true)}>Delete</Button>}
          </>
        }
      />
      <NextStep
        state={state}
        action={
          main === 'post' ? <Button variant="primary" icon={<PackageCheck />} onClick={() => setPosting(true)}>Post to stock</Button>
          : main === 'edit' ? <Button variant="primary" icon={<Pencil />} onClick={edit}>Edit</Button>
          : main === 'delete' ? <Button variant="primary" icon={<Trash2 />} onClick={() => setDeleting(true)}>Delete</Button>
          : main === 'bill' ? <Button variant="primary" icon={<Receipt />} onClick={() => void navigate(`/supplier-bills/new?grn=${grn.id}`)}>Make supplier bill</Button>
          : grn.billId !== null ? <Button asChild><Link to={`/supplier-bills/${grn.billId}`}>Open bill {grn.billNo}</Link></Button>
          : state.kind === 'done' && <Button asChild><Link to="/goods-receipts">Back to goods receipts</Link></Button>
        }
      />
      <div className={styles.stack}>
        {grn.status === 'Posted' && rejectedTotal && <Notice tone="warn">Some goods were rejected. They did not go into stock.</Notice>}
        <DetailLayout
          main={
            <Card>
              <CardBody>
                <Tabs remember="goods-receipt" defaultValue="lines">
                  <TabsList aria-label="Goods receipt">
                    <TabsTrigger value="lines">Lines</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                    <TabsTrigger value="files">Files</TabsTrigger>
                  </TabsList>
                  <TabsContent value="lines"><Lines grn={grn} /></TabsContent>
                  <TabsContent value="activity"><RecordActivity type="goods-receipt" id={grn.id} /></TabsContent>
                  <TabsContent value="files"><RecordAttachments type="goods-receipt" id={grn.id} /></TabsContent>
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
              {grn.notes && (
                <Card>
                  <CardHeader title="Notes" />
                  <CardBody><p className={styles.notes}>{grn.notes}</p></CardBody>
                </Card>
              )}
            </div>
          }
        />
      </div>
      {posting && (
        <PostDialog
          grn={grn}
          onClose={() => setPosting(false)}
          onPost={async () => {
            const saved = await postGoodsReceipt(grn.id, grn.version)
            queryClient.setQueryData(goodsReceiptKey(saved.id), saved)
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: GOODS_RECEIPTS_KEY }),
              queryClient.invalidateQueries({ queryKey: PURCHASE_ORDERS_KEY }),
              queryClient.invalidateQueries({ queryKey: MATERIALS_KEY }),
              queryClient.invalidateQueries({ queryKey: recordKey('goods-receipt', grn.id) }),
            ])
            toast({ tone: 'success', title: `${grn.number} posted. Stock is updated.` })
          }}
        />
      )}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${grn.number}?`}
          description="Only for a receipt made by mistake. It disappears from the lists; the audit log keeps it. The number is not used again."
          action="Delete goods receipt"
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deleteGoodsReceipt(grn.id)
            await queryClient.invalidateQueries({ queryKey: GOODS_RECEIPTS_KEY })
            toast({ tone: 'success', title: `${grn.number} deleted` })
            void navigate('/goods-receipts')
          }}
        />
      )}
    </>
  )
}

/** The lines as received. Rates come only with See cost. */
function Lines({ grn }: { grn: GoodsReceipt }) {
  const showRate = grn.lines.some((l) => l.rate !== undefined)
  return (
    <div className={styles.tableWrap}>
      <table className={styles.lines}>
        <thead>
          <tr>
            <th>Material</th>
            <th className={styles.num}>Received</th>
            <th className={styles.num}>Accepted</th>
            <th className={styles.num}>Rejected</th>
            {showRate && <th className={styles.num}>Rate</th>}
          </tr>
        </thead>
        <tbody>
          {grn.lines.map((l, i) => (
            <tr key={i}>
              <td className={styles.wide}>
                <span className={styles.itemText}>
                  <span>{l.materialName}</span>
                  <span className={styles.meta}>{[l.materialCode, l.note].filter(Boolean).join(' · ')}</span>
                </span>
              </td>
              <td className={styles.num}><span className={styles.cellLabel}>Received</span>{l.receivedQuantity} {l.unit}</td>
              <td className={styles.num}><span className={styles.cellLabel}>Accepted</span>{l.acceptedQuantity} {l.unit}</td>
              <td className={styles.num}><span className={styles.cellLabel}>Rejected</span>{l.rejectedQuantity}</td>
              {showRate && <td className={styles.num}><span className={styles.cellLabel}>Rate</span>{formatINR(l.rate ?? 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PostDialog({ grn, onClose, onPost }: { grn: GoodsReceipt; onClose: () => void; onPost: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const accepted = grn.lines.filter((l) => l.acceptedQuantity > 0).length
  const go = async () => {
    setBusy(true)
    try {
      await onPost()
      onClose()
    } catch (err) {
      setError(saveProblem(err, 'goods receipt').message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Post ${grn.number} to stock?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button variant="primary" loading={busy} onClick={() => void go()}>Post to stock</Button>
        </>
      }
    >
      {error && <Notice tone="bad">{error}</Notice>}
      <p>The accepted quantity of {accepted} {accepted === 1 ? 'material goes' : 'materials go'} into stock{grn.purchaseOrderId ? ` and ${grn.purchaseOrderNumber} follows` : ''}. A posted receipt cannot be changed; mistakes are fixed with a stock adjustment.</p>
    </Dialog>
  )
}
