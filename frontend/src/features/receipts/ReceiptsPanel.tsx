import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DataTable, State } from '../../shared/ui'
import { FirstShown } from '../../shared/records/FirstShown'
import page from '../../shared/ui/page.module.css'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { CancelReceiptDialog, RefundedDialog } from './ReceiptDialogs'
import { receiptColumns, useReceiptPdf } from './receiptColumns'
import { getReceipts, RECEIPTS_KEY, type Receipt } from './receiptsApi'

/** The receipts of one order or one customer (their Receipts tab). */
export function ReceiptsPanel({ orderId, customerId }: { orderId?: number; customerId?: number }) {
  const canPrint = usePermission(SCREENS.receipts, 'print')
  const canCreate = usePermission(SCREENS.receipts, 'create')
  const who = useWho()
  const pdf = useReceiptPdf()
  const [cancelling, setCancelling] = useState<Receipt | null>(null)
  const [refunding, setRefunding] = useState<Receipt | null>(null)
  const params = {
    sort: 'receiptDate', search: '', status: 'all', modeId: '', from: '', to: '', orderId: orderId ? String(orderId) : '', customerId: customerId ? String(customerId) : '', page: 1, pageSize: 100,
  }
  const { data, isPending, isLoadingError: isError } = useQuery({ queryKey: [...RECEIPTS_KEY, 'list', params], queryFn: ({ signal }) => getReceipts(params, signal) })
  if (isError) return <State kind="error" title="Could not load the receipts" />
  const first = data?.items[0]
  return (
    <div className={page.stack}>
      <DataTable
        caption="Receipts"
        columns={receiptColumns({ withOrder: !orderId, withCustomer: false, onCancel: setCancelling, onRefund: setRefunding, onPdf: (r) => void pdf(r), canPrint })}
        data={data?.items ?? []}
        getRowId={(r) => String(r.id)}
        loading={isPending}
        empty={<State title="No receipts yet" description={canCreate ? 'Use Receive payment to record the first one.' : `Payments are received by ${who(SCREENS.receipts, 'create')}.`} />}
      />
      <FirstShown data={data} to={`/receipts?search=${encodeURIComponent((orderId ? first?.orderNumber : first?.customerName) ?? '')}`} />
      {cancelling && <CancelReceiptDialog receipt={cancelling} onClose={() => setCancelling(null)} />}
      {refunding && <RefundedDialog receipt={refunding} onClose={() => setRefunding(null)} />}
    </div>
  )
}
