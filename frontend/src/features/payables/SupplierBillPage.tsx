import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { Ban, IndianRupee, Pencil } from 'lucide-react'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, isFinished, KeyValueList, LineCell, LinesTable, NextStep, Notice, RecordHeader, State, Tabs,
  TabsContent, TabsList, TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { PoTotals } from '../purchase/PurchaseOrderPage'
import { billKey, BILL_STATUS_BADGE, BILL_STATUS_NAME, cancelBill, getBill, refreshPayables, type SupplierBill } from './payablesApi'
import { supplierBillNext } from './payablesNext'
import { PaySupplierDialog, ReasonDialog } from './PayablesDialogs'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

/** One supplier bill (/supplier-bills/:id): lines, totals, payments, Pay supplier, Activity and Files. */
export function SupplierBillPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canSee = usePermission(SCREENS.supplierBills, 'view')
  const canSeePayables = usePermission(SCREENS.payables, 'view')
  const canSeeReceipts = usePermission(SCREENS.goodsReceipts, 'view')
  const who = useWho()
  const [paying, setPaying] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const { data: bill, isLoadingError: isError, error } = useQuery({ queryKey: billKey(id), queryFn: ({ signal }) => getBill(id, signal) })

  if (isError) return <RecordError title="Could not open this bill" error={error} />
  if (!bill || !canSee) return <PageSkeleton />

  const { state, main } = supplierBillNext(bill, who(SCREENS.supplierPayments, 'create'))
  const rows: KeyValue[] = [
    { label: 'Supplier', value: <Link className={styles.link} to={`/suppliers/${bill.supplierId}`}>{bill.supplier}</Link> },
    { label: 'Bill date', value: formatDate(bill.billDate) },
    { label: 'Goods receipt', value: bill.goodsReceiptId ? <Link className={styles.link} to={`/goods-receipts/${bill.goodsReceiptId}`}>{bill.goodsReceiptNumber}</Link> : '—' },
    { label: 'Paid', value: formatINR(bill.amountPaid) },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Supplier bills', to: '/supplier-bills' }, { label: bill.billNo }]} />
      <RecordHeader
        title={bill.supplier}
        number={bill.billNo}
        badge={<Badge variant={BILL_STATUS_BADGE[bill.status]}>{BILL_STATUS_NAME[bill.status]}</Badge>}
        facts={[
          { label: 'Total', value: formatINR(bill.totals.grandTotal) },
          bill.status !== 'Cancelled' && { label: 'Balance', value: formatINR(bill.balance) },
          { label: 'Due', value: formatDate(bill.dueDate) },
        ]}
        actions={
          <>
            {bill.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/supplier-bills/${bill.id}/edit`)}>Edit</Button>}
            {bill.canCancel && <Button variant="ghost" icon={<Ban />} onClick={() => setCancelling(true)}>Cancel bill</Button>}
          </>
        }
      />
      <NextStep
        state={state}
        action={
          main ? <Button variant="primary" icon={<IndianRupee />} onClick={() => setPaying(true)}>Pay supplier</Button>
          : bill.status === 'Cancelled' && bill.goodsReceiptId !== null && canSeeReceipts ? <Button asChild><Link to={`/goods-receipts/${bill.goodsReceiptId}`}>Open {bill.goodsReceiptNumber}</Link></Button>
          : isFinished(state) && canSeePayables && <Button asChild><Link to="/payables">Open Payables</Link></Button>
        }
      />
      <div className={styles.stack}>
        {bill.status === 'Cancelled' && bill.cancelReason && <Notice tone="bad">Cancelled: {bill.cancelReason}</Notice>}
        <DetailLayout
          main={
            <Card>
              <CardBody>
                <Tabs remember="supplier-bill" defaultValue="lines">
                  <TabsList aria-label="Supplier bill">
                    <TabsTrigger value="lines">Lines</TabsTrigger>
                    <TabsTrigger value="payments">Payments</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                    <TabsTrigger value="files">Files</TabsTrigger>
                  </TabsList>
                  <TabsContent value="lines">
                    <div className={styles.stack}>
                      <Lines bill={bill} />
                      <PoTotals totals={bill.totals} />
                    </div>
                  </TabsContent>
                  <TabsContent value="payments"><Payments bill={bill} /></TabsContent>
                  <TabsContent value="activity"><RecordActivity type="supplier-bill" id={bill.id} /></TabsContent>
                  <TabsContent value="files"><RecordAttachments type="supplier-bill" id={bill.id} /></TabsContent>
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
              {bill.notes && (
                <Card>
                  <CardHeader title="Notes" />
                  <CardBody><p className={styles.notes}>{bill.notes}</p></CardBody>
                </Card>
              )}
            </div>
          }
        />
      </div>
      {paying && <PaySupplierDialog supplierId={bill.supplierId} billId={bill.id} onClose={() => setPaying(false)} />}
      {cancelling && (
        <ReasonDialog
          title={`Cancel bill ${bill.billNo}?`}
          description="The bill stops counting as owed. Its goods receipt can be billed again."
          label="Why is it cancelled?"
          action="Cancel bill"
          onClose={() => setCancelling(false)}
          onSave={async (reason) => {
            const saved = await cancelBill(bill.id, reason, bill.version)
            queryClient.setQueryData(billKey(saved.id), saved)
            await refreshPayables(queryClient)
            toast({ tone: 'success', title: `Bill ${bill.billNo} cancelled` })
          }}
        />
      )}
    </>
  )
}

function Lines({ bill }: { bill: SupplierBill }) {
  return (
    <LinesTable caption="Bill lines" columns={['Item', { header: 'Qty', num: true }, { header: 'Rate', num: true }, { header: 'GST', num: true }, { header: 'Amount', num: true }]}>
      {bill.lines.map((l, i) => (
        <tr key={i}>
          <LineCell wide>
            <span className={styles.itemText}>
              <span>{l.description}</span>
              {l.hsnCode && <span className={styles.meta}>HSN {l.hsnCode}</span>}
            </span>
          </LineCell>
          <LineCell num label="Qty">{l.quantity}</LineCell>
          <LineCell num label="Rate">{formatINR(l.rate)}</LineCell>
          <LineCell num label="GST">{l.gstPercent}%</LineCell>
          <LineCell num total label="Amount">{formatINR(l.amount)}</LineCell>
        </tr>
      ))}
    </LinesTable>
  )
}

function Payments({ bill }: { bill: SupplierBill }) {
  if (bill.payments.length === 0) return <State title="No payment yet" description="Payments made against this bill show here." />
  return (
    <LinesTable caption="Payments of this bill" columns={['Payment', 'Date', { header: 'Amount', num: true }]}>
      {bill.payments.map((p) => (
        <tr key={p.paymentId}>
          <LineCell wide><Link className={styles.link} to={`/supplier-payments/${p.paymentId}`}>{p.number}</Link></LineCell>
          <LineCell label="Date">{formatDate(p.paymentDate)}</LineCell>
          <LineCell num total label="Amount">{formatINR(p.amount)}</LineCell>
        </tr>
      ))}
    </LinesTable>
  )
}
