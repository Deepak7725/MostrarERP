import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import {
  Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, Input, PageHeader, Pagination, SearchInput, Select, State, Toolbar,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import styles from './Receipts.module.css'
import { CancelReceiptDialog, RefundedDialog } from './ReceiptDialogs'
import { receiptColumns, useReceiptPdf } from './receiptColumns'
import { exportReceipts, getReceiptOptions, getReceipts, RECEIPT_OPTIONS_KEY, RECEIPTS_KEY, type Receipt } from './receiptsApi'

const FILTERS = { status: 'all', modeId: '', from: '', to: '' }

/** Screen column → the server's export column keys (Application/Sales ReceiptExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'customerName', 'orderNumber', 'invoices'],
  receiptDate: ['receiptDate'],
  amount: ['amount', 'credit'],
  mode: ['mode', 'reference', 'bankAccount'],
  status: ['status'],
}

/**
 * Receipts (task 2.1, spec §10): every receipt, newest first. Receipts are recorded from an order (Receive payment), so there
 * is no "New receipt" button here. Filters: status, paid by, from and to date. Standard list kit.
 */
export function ReceiptsPage() {
  const canExport = usePermission(SCREENS.receipts, 'export')
  const who = useWho()
  const canCreate = usePermission(SCREENS.receipts, 'create')
  const canSeeOrders = usePermission(SCREENS.orders)
  const canPrint = usePermission(SCREENS.receipts, 'print')
  const pdf = useReceiptPdf()
  const [cancelling, setCancelling] = useState<Receipt | null>(null)
  const [refunding, setRefunding] = useState<Receipt | null>(null)
  const list = useListState('billing.receipts', { filters: FILTERS, sort: '-number' })
  const query = { sort: list.sort, search: list.search, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...RECEIPTS_KEY, 'list', params],
    queryFn: ({ signal }) => getReceipts(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: RECEIPT_OPTIONS_KEY, queryFn: ({ signal }) => getReceiptOptions(signal) })

  const columns = receiptColumns({ withOrder: true, withCustomer: true, onCancel: setCancelling, onRefund: setRefunding, onPdf: (r) => void pdf(r), canPrint })
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])

  return (
    <>
      <PageHeader title="Receipts" description="Advances received from customers. Record one from the order with Receive payment." />
      <Card>
        <CardBody>
          <Toolbar
            actions={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportReceipts(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search receipts" placeholder="Receipt, customer, order or reference" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="all">All statuses</option>
              <option value="Received">Received</option>
              <option value="Cancelled">Cancelled</option>
            </Select>
            <Select aria-label="Paid by" value={list.filters.modeId} onChange={(e) => list.setFilters({ modeId: e.target.value })}>
              <option value="">Any mode</option>
              {options?.modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
            <label className={styles.filter}>
              <span className={styles.filterLabel}>From</span>
              <Input type="date" value={list.filters.from} max={list.filters.to || undefined} onChange={(e) => list.setFilters({ from: e.target.value })} />
            </label>
            <label className={styles.filter}>
              <span className={styles.filterLabel}>To</span>
              <Input type="date" value={list.filters.to} min={list.filters.from || undefined} onChange={(e) => list.setFilters({ to: e.target.value })} />
            </label>
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the receipts" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Receipts"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(r) => String(r.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No receipt matches" description="Change the search or filters." />
                  ) : (
                    <State title="No receipts yet" description={canCreate ? 'Open an order and choose Receive payment.' : `Payments are received by ${who(SCREENS.receipts, 'create')}.`} action={canCreate && canSeeOrders && <Button asChild variant="primary"><Link to="/orders">Open orders</Link></Button>} />
                  )
                }
              />
              {data && data.total > 0 && (
                <Pagination page={list.page} pageSize={list.pageSize} total={data.total} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} />
              )}
            </>
          )}
        </CardBody>
      </Card>
      {cancelling && <CancelReceiptDialog receipt={cancelling} onClose={() => setCancelling(null)} />}
      {refunding && <RefundedDialog receipt={refunding} onClose={() => setRefunding(null)} />}
    </>
  )
}
