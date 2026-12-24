import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { FileDown, X } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, KeyValueList, NextStep, Notice, PageHeader, State, Tabs, TabsContent, TabsList, TabsTrigger,
  useToast, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { SCREENS, usePermission } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { saveProblem } from '../settings/saveProblem'
import { CancelCreditNoteDialog } from './CollectionDialogs'
import { CREDIT_NOTE_BADGE, creditNoteKey, downloadCreditNotePdf, getCreditNote, type CreditNote } from './collectionsApi'
import { creditNoteDone } from './creditNoteNext'
import styles from '../quotations/Quotations.module.css'

/** One credit note (/credit-notes/:id): read only, with PDF and Cancel (Owner). */
export function CreditNotePage() {
  const id = Number(useParams().id)
  const { data: note, isLoadingError: isError } = useQuery({ queryKey: creditNoteKey(id), queryFn: ({ signal }) => getCreditNote(id, signal) })
  if (isError) return <State kind="error" title="Could not open this credit note" description="It may not exist, or you may not have access to it." />
  if (!note) return <PageSkeleton />
  return <CreditNoteView note={note} />
}

function CreditNoteView({ note }: { note: CreditNote }) {
  const toast = useToast()
  const canPrint = usePermission(SCREENS.creditNotes, 'print')
  const canSeeInvoices = usePermission(SCREENS.invoices, 'view')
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
    { label: 'Date', value: formatDate(note.noteDate) },
    { label: 'Reason', value: note.reason },
    { label: 'Off the invoice', value: formatINR(note.applied) },
    ...(credit > 0 ? [{ label: 'Customer credit', value: formatINR(credit) }] : []),
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Credit notes', to: '/credit-notes' }, { label: note.number }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{note.number}</span>
            <Badge variant={CREDIT_NOTE_BADGE[note.status]}>{note.status}</Badge>
          </span>
        }
        description={note.customerName}
        actions={
          <>
            {canPrint && <Button variant="secondary" icon={<FileDown />} onClick={() => void pdf()}>PDF</Button>}
            {note.canCancel && <Button variant="ghost" icon={<X />} onClick={() => setCancelling(true)}>Cancel credit note</Button>}
          </>
        }
      />
      <NextStep
        state={{ kind: 'done', text: creditNoteDone(note.status, credit) }}
        action={canSeeInvoices && <Button asChild><Link to={`/invoices/${note.invoiceId}`}>Back to the invoice</Link></Button>}
      />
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
                    <div className={styles.tableWrap}>
                      <table className={styles.lines}>
                        <thead>
                          <tr>
                            <th>Item</th>
                            <th>HSN/SAC</th>
                            <th className={styles.num}>Qty</th>
                            <th className={styles.num}>Rate</th>
                            <th className={styles.num}>Taxable</th>
                            <th className={styles.num}>{t.isInterState ? 'IGST' : 'CGST + SGST'}</th>
                            <th className={styles.num}>Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {note.lines.map((l) => (
                            <tr key={l.invoiceLineId}>
                              <td className={styles.wide}>{l.description}</td>
                              <td><span className={styles.cellLabel} aria-hidden="true">HSN/SAC</span>{l.hsnCode ?? '—'}</td>
                              <td className={styles.num}><span className={styles.cellLabel} aria-hidden="true">Qty</span>{l.quantity} {l.unit}</td>
                              <td className={styles.num}><span className={styles.cellLabel} aria-hidden="true">Rate</span>{formatINR(l.rate)}</td>
                              <td className={styles.num}><span className={styles.cellLabel} aria-hidden="true">Taxable</span>{formatINR(l.taxable)}</td>
                              <td className={styles.num}><span className={styles.cellLabel} aria-hidden="true">GST</span>{formatINR(l.gst)} <span className={styles.meta}>{l.gstPercent}%</span></td>
                              <td className={styles.num}><span className={styles.cellLabel} aria-hidden="true">Amount</span>{formatINR(l.amount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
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
