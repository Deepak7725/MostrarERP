import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { FileDown, FileText, X } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, KeyValueList, LineCell, LinesTable, NextStep, Notice, RecordHeader, Tabs,
  TabsContent, TabsList, TabsTrigger, useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { getInvoice, invoiceKey } from '../invoices/invoicesApi'
import { useMakeInvoice } from '../invoices/useMakeInvoice'
import { CheckingOrder } from '../orders/CheckingOrder'
import { OrderNextStep } from '../orders/OrderNextStep'
import { getOrder, orderKey } from '../orders/ordersApi'
import { saveProblem } from '../settings/saveProblem'
import { CancelCreditNoteDialog } from './CollectionDialogs'
import { CREDIT_NOTE_BADGE, creditNoteKey, downloadCreditNotePdf, getCreditNote, type CreditNote } from './collectionsApi'
import { creditNoteDone, creditNoteNext } from './creditNoteNext'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

/** One credit note (/credit-notes/:id): read only, with PDF and Cancel (Owner). */
export function CreditNotePage() {
  const id = Number(useParams().id)
  const { data: note, isLoadingError: isError, error } = useQuery({ queryKey: creditNoteKey(id), queryFn: ({ signal }) => getCreditNote(id, signal) })
  if (isError) return <RecordError title="Could not open this credit note" error={error} />
  if (!note) return <PageSkeleton />
  return <CreditNoteView note={note} />
}

function CreditNoteView({ note }: { note: CreditNote }) {
  const toast = useToast()
  const canPrint = usePermission(SCREENS.creditNotes, 'print')
  const canSeeInvoices = usePermission(SCREENS.invoices, 'view')
  const canSeeOrders = usePermission(SCREENS.orders, 'view')
  const who = useWho()
  const invoice = useMakeInvoice()
  // Task H.4: goods to bill again are billed on the order, which the note reaches through its invoice.
  const again = note.billAgain && note.status === 'Issued' && canSeeInvoices && canSeeOrders
  const { data: billed, isLoading: findingOrder } = useQuery({ queryKey: invoiceKey(note.invoiceId), queryFn: ({ signal }) => getInvoice(note.invoiceId, signal), enabled: again })
  const orderId = again ? billed?.orderId : undefined
  const { data: order, isLoading: checkingOrder } = useQuery({
    queryKey: orderKey(orderId ?? 0), queryFn: ({ signal }) => getOrder(orderId!, signal), enabled: orderId !== undefined,
  })
  const next = creditNoteNext(note, order, who(SCREENS.invoices, 'create'))
  const [cancelling, setCancelling] = useState(false)
  const t = note.totals
  const credit = note.status === 'Issued' ? t.grandTotal - note.applied : 0

  const pdf = async () => {
    try {
      await downloadCreditNotePdf(note.id)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'credit note').message })
    }
  }

  const rows: KeyValue[] = [
    { label: 'Customer', value: <Link className={styles.link} to={`/customers/${note.customerId}`}>{note.customerName}</Link> },
    { label: 'Invoice', value: <Link className={styles.link} to={`/invoices/${note.invoiceId}`}>{note.invoiceNumber}</Link> },
    { label: 'Reason', value: note.reason },
    ...(note.billAgain ? [{ label: 'Bill these goods again', value: 'Yes' }] : []),
    ...(credit > 0 ? [{ label: 'Customer credit', value: formatINR(credit) }, { label: 'Credit still free', value: formatINR(note.creditLeft) }] : []),
    ...(note.paidBack > 0 ? [{ label: 'Credit paid back', value: formatINR(note.paidBack) }] : []),
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Credit notes', to: '/credit-notes' }, { label: note.number }]} />
      <RecordHeader
        title={note.customerName}
        number={note.number}
        badge={<Badge variant={CREDIT_NOTE_BADGE[note.status]}>{note.status}</Badge>}
        facts={[
          { label: 'Total', value: formatINR(t.grandTotal) },
          { label: 'Off the invoice', value: formatINR(note.applied) },
          { label: 'Date', value: formatDate(note.noteDate) },
        ]}
        actions={
          <>
            {canPrint && <Button variant="secondary" icon={<FileDown />} onClick={() => void pdf()}>PDF</Button>}
            {note.canCancel && <Button variant="ghost" icon={<X />} onClick={() => setCancelling(true)}>Cancel credit note</Button>}
          </>
        }
      />
      {findingOrder || checkingOrder ? <CheckingOrder /> : next ? (
        <NextStep
          state={next.state}
          action={next.main && order && <Button variant="primary" icon={<FileText />} loading={invoice.making} onClick={() => void invoice.make(order.id)}>Make invoice</Button>}
        />
      ) : order ? <OrderNextStep orderId={order.id} done={creditNoteDone(note.status, credit)} /> : (
        <NextStep
          state={creditNoteDone(note.status, credit)}
          action={canSeeInvoices && <Button asChild><Link to={`/invoices/${note.invoiceId}`}>Back to the invoice</Link></Button>}
        />
      )}
      <div className={styles.stack}>
        {note.status === 'Cancelled' && <Notice tone="bad">Cancelled: {note.cancelReason}</Notice>}
        <DetailLayout
          main={
            <Card>
              <CardBody>
                <Tabs remember="credit-note" defaultValue="lines">
                  <TabsList aria-label="Credit note">
                    <TabsTrigger value="lines">Lines</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                    <TabsTrigger value="files">Files</TabsTrigger>
                  </TabsList>
                  <TabsContent value="lines">
                    <LinesTable caption="Credit note lines" columns={['Item', { header: 'Qty', num: true }, { header: 'Rate', num: true }, { header: 'Taxable', num: true }, { header: 'GST', num: true }, { header: 'Amount', num: true }]}>
                      {note.lines.map((l) => (
                        <tr key={l.invoiceLineId}>
                          <LineCell wide>
                            <span className={styles.itemText}>
                              <span>{l.description}</span>
                              {l.hsnCode && <span className={styles.meta}>HSN {l.hsnCode}</span>}
                            </span>
                          </LineCell>
                          <LineCell num label="Qty">{l.quantity} {l.unit}</LineCell>
                          <LineCell num label="Rate">{formatINR(l.rate)}</LineCell>
                          <LineCell num label="Taxable">{formatINR(l.taxable)}</LineCell>
                          <LineCell num label="GST">{formatINR(l.gst)} <span className={styles.under}>{l.gstPercent}%</span></LineCell>
                          <LineCell num total label="Amount">{formatINR(l.amount)}</LineCell>
                        </tr>
                      ))}
                    </LinesTable>
                  </TabsContent>
                  <TabsContent value="activity"><RecordActivity type="credit-note" id={note.id} /></TabsContent>
                  <TabsContent value="files"><RecordAttachments type="credit-note" id={note.id} /></TabsContent>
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
                <CardBody>
                  <dl className={styles.totals} aria-label="Totals">
                    <dt>Taxable value</dt>
                    <dd>{formatINR(t.taxable)}</dd>
                    {t.isInterState ? (
                      <><dt>IGST</dt><dd>{formatINR(t.igst)}</dd></>
                    ) : (
                      <><dt>CGST</dt><dd>{formatINR(t.cgst)}</dd><dt>SGST</dt><dd>{formatINR(t.sgst)}</dd></>
                    )}
                    {t.roundOff !== 0 && <><dt>Round off</dt><dd>{formatINR(t.roundOff)}</dd></>}
                    <dt className={styles.grand}>Credit note total</dt>
                    <dd className={styles.grand}>{formatINR(t.grandTotal)}</dd>
                    <p className={styles.words}>{t.amountInWords}</p>
                  </dl>
                </CardBody>
              </Card>
            </div>
          }
        />
      </div>
      {cancelling && <CancelCreditNoteDialog note={note} onClose={() => setCancelling(false)} />}
    </>
  )
}
