import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { Ban } from 'lucide-react'
import { SCREENS, usePermission } from '../auth/permissions'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, KeyValueList, LineCell, LinesTable, NextStep, Notice, RecordHeader, State, Tabs,
  TabsContent, TabsList, TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { cancelSupplierPayment, getSupplierPayment, PAYMENT_STATUS_BADGE, paymentKey, refreshPayables } from './payablesApi'
import { supplierPaymentNext } from './payablesNext'
import { ReasonDialog } from './PayablesDialogs'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

/** One supplier payment (/supplier-payments/:id): the bills it paid, Cancel (Owner), Activity and Files. */
export function SupplierPaymentPage() {
  const id = Number(useParams().id)
  const queryClient = useQueryClient()
  const toast = useToast()
  const canSee = usePermission(SCREENS.supplierPayments, 'view')
  const canSeeBills = usePermission(SCREENS.supplierBills, 'view')
  const canSeePayables = usePermission(SCREENS.payables, 'view')
  const [cancelling, setCancelling] = useState(false)
  const { data: p, isLoadingError: isError, error } = useQuery({ queryKey: paymentKey(id), queryFn: ({ signal }) => getSupplierPayment(id, signal) })

  if (isError) return <RecordError title="Could not open this payment" error={error} />
  if (!p || !canSee) return <PageSkeleton />

  const rows: KeyValue[] = [
    { label: 'Supplier', value: <Link className={styles.link} to={`/suppliers/${p.supplierId}`}>{p.supplier}</Link> },
    { label: 'Bank account', value: p.bankAccount ?? '—' },
    { label: 'Reference', value: p.reference ?? '—' },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Supplier payments', to: '/supplier-payments' }, { label: p.number }]} />
      <RecordHeader
        title={p.supplier}
        number={p.number}
        badge={<Badge variant={PAYMENT_STATUS_BADGE[p.status]}>{p.status}</Badge>}
        facts={[
          { label: 'Amount', value: formatINR(p.amount) },
          { label: 'Date', value: formatDate(p.paymentDate) },
          { label: 'Paid by', value: p.mode },
        ]}
        actions={p.canCancel && <Button variant="ghost" icon={<Ban />} onClick={() => setCancelling(true)}>Cancel payment</Button>}
      />
      <NextStep
        state={supplierPaymentNext(p)}
        action={
          p.bills.length === 1 && canSeeBills ? <Button asChild><Link to={`/supplier-bills/${p.bills[0].billId}`}>Open bill {p.bills[0].billNo}</Link></Button>
          : canSeePayables && <Button asChild><Link to="/payables">Open Payables</Link></Button>
        }
      />
      <div className={styles.stack}>
        {p.status === 'Cancelled' && p.cancelReason && <Notice tone="bad">Cancelled: {p.cancelReason}</Notice>}
        <DetailLayout
          main={
            <Card>
              <CardBody>
                <Tabs remember="supplier-payment" defaultValue="bills">
                  <TabsList aria-label="Supplier payment">
                    <TabsTrigger value="bills">Bills paid</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                    <TabsTrigger value="files">Files</TabsTrigger>
                  </TabsList>
                  <TabsContent value="bills">
                    {p.bills.length === 0 ? (
                      <State title="No bill is paid by this payment" description="A cancelled payment no longer pays any bill." />
                    ) : (
                      <LinesTable caption="Bills paid" columns={['Bill', 'Bill date', { header: 'Paid', num: true }]}>
                        {p.bills.map((b) => (
                          <tr key={b.billId}>
                            <LineCell wide><Link className={styles.link} to={`/supplier-bills/${b.billId}`}>{b.billNo}</Link></LineCell>
                            <LineCell label="Bill date">{formatDate(b.billDate)}</LineCell>
                            <LineCell num total label="Paid">{formatINR(b.amount)}</LineCell>
                          </tr>
                        ))}
                      </LinesTable>
                    )}
                  </TabsContent>
                  <TabsContent value="activity"><RecordActivity type="supplier-payment" id={p.id} /></TabsContent>
                  <TabsContent value="files"><RecordAttachments type="supplier-payment" id={p.id} /></TabsContent>
                </Tabs>
              </CardBody>
            </Card>
          }
          aside={
            <Card>
              <CardHeader title="Details" />
              <CardBody><KeyValueList rows={rows} /></CardBody>
            </Card>
          }
        />
      </div>
      {cancelling && (
        <ReasonDialog
          title={`Cancel payment ${p.number}?`}
          description={`The number stays used. ${formatINR(p.amount)} stops counting as paid: its bills owe it again.`}
          label="Why is it cancelled?"
          action="Cancel payment"
          onClose={() => setCancelling(false)}
          onSave={async (reason) => {
            const saved = await cancelSupplierPayment(p.id, reason, p.version)
            queryClient.setQueryData(paymentKey(saved.id), saved)
            await refreshPayables(queryClient)
            toast({ tone: 'success', title: `Payment ${p.number} cancelled` })
          }}
        />
      )}
    </>
  )
}
