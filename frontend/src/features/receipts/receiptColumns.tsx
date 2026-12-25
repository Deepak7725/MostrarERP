import { Link } from 'react-router'
import { FileDown, X } from 'lucide-react'
import { Badge, Button, useToast, type Column } from '../../shared/ui'
import { formatDate, formatINR } from '../../shared/lib/format'
import styles from '../../shared/ui/page.module.css'
import { downloadReceiptPdf, RECEIPT_BADGE, type Receipt } from './receiptsApi'

const OUTCOME_TEXT = { Refund: 'To be refunded', Credit: 'Kept as customer credit' } as const

/** Columns shared by the Receipts list, the order's tab and the customer's tab. The order column is left out on an order. */
export function receiptColumns(opts: { withOrder: boolean; withCustomer: boolean; onCancel: (r: Receipt) => void; onRefund: (r: Receipt) => void; onPdf: (r: Receipt) => void; canPrint: boolean }): Column<Receipt>[] {
  return [
    {
      id: 'number',
      header: 'Receipt',
      primary: true,
      hideable: false,
      sortKey: 'number',
      cell: (r) => (
        <span className={styles.person}>
          <span>{opts.withCustomer ? r.customerName : r.number}</span>
          <span className={styles.meta}>
            {opts.withCustomer && r.number}
            {opts.withCustomer && opts.withOrder && ' · '}
            {opts.withOrder && r.orderId !== null && <Link className={styles.link} to={`/orders/${r.orderId}`}>{r.orderNumber}</Link>}
            {opts.withOrder && r.orderId === null && (r.invoices ?? 'Customer credit')}
          </span>
        </span>
      ),
    },
    { id: 'receiptDate', header: 'Date', phone: 'plain', sortKey: 'receiptDate', cell: (r) => <span className={styles.nowrap}>{formatDate(r.receiptDate)}</span> },
    {
      id: 'amount',
      header: 'Amount',
      phone: 'amount',
      sortKey: 'amount',
      money: (r) => r.amount,
    },
    {
      id: 'mode',
      header: 'Paid by',
      phone: 'plain',
      cell: (r) => (
        <span className={styles.person}>
          <span>{r.mode}</span>
          <span className={styles.meta}>{[r.reference, r.bankAccount].filter(Boolean).join(' · ')}</span>
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      sortKey: 'status',
      cell: (r) => (
        <span className={styles.person}>
          <Badge variant={RECEIPT_BADGE[r.status]}>{r.status}</Badge>
          {r.cancelReason && <span className={styles.meta}>{r.cancelReason}</span>}
          {r.orderCancelOutcome && !r.refundedOn && <span className={styles.meta}>{OUTCOME_TEXT[r.orderCancelOutcome]}</span>}
          {/* Here, not among the actions: on a laptop those are out of sight to the right, and this is the order's next step (task G.1). */}
          {r.canMarkRefunded && <Button size="sm" aria-label={`Mark receipt ${r.number} refunded`} onClick={() => opts.onRefund(r)}>Mark refunded</Button>}
          {r.refundedOn && <span className={styles.meta}>{[formatDate(r.refundedOn), r.refundMode, r.refundReference].filter(Boolean).join(' · ')}</span>}
          {r.creditOnOrders && <span className={styles.meta}>Credit used on {r.creditOnOrders}</span>}
          {r.paidBack > 0 && <span className={styles.meta}>{formatINR(r.paidBack)} paid back</span>}
          {r.credit > 0 && <span className={styles.meta}>{formatINR(r.credit)} credit left</span>}
        </span>
      ),
    },
    {
      id: 'actions',
      header: '',
      hideable: false,
      align: 'end',
      cell: (r) => (
        <span className={styles.nowrap}>
          {opts.canPrint && <Button variant="ghost" size="sm" icon={<FileDown />} aria-label={`Print receipt ${r.number}`} onClick={() => opts.onPdf(r)}>Print</Button>}
          {r.canCancel && <Button variant="ghost" size="sm" icon={<X />} aria-label={`Cancel receipt ${r.number}`} onClick={() => opts.onCancel(r)}>Cancel</Button>}
        </span>
      ),
    },
  ]
}

/** Prints a receipt (downloads the A5 PDF) with an error toast. */
export function useReceiptPdf() {
  const toast = useToast()
  return async (r: Receipt) => {
    try {
      await downloadReceiptPdf(r.id)
    } catch {
      toast({ tone: 'error', title: 'Could not make the PDF. Try again.' })
    }
  }
}
