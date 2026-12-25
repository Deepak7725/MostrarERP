import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, DateRange, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Toolbar, filtersOn, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatDate } from '../../shared/lib/format'
import { FirstShown } from '../../shared/records/FirstShown'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  exportInvoices, getInvoices, getInvoiceStatuses, INVOICE_BADGE, INVOICE_STATUSES_KEY, invoiceStatusName, INVOICES_KEY, type InvoiceListItem, type StatusOption,
} from './invoicesApi'
import { TallyExportDialog } from './TallyExportDialog'
import styles from '../../shared/ui/page.module.css'

const FILTERS = { status: '', from: '', to: '' }

/** Screen column → the server's export column keys (Application/Sales InvoiceExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'customerName'],
  status: ['status'],
  order: ['orderNumber'],
  invoiceDate: ['invoiceDate'],
  grandTotal: ['grandTotal'],
  balance: ['balance'],
  dueDate: ['dueDate'],
}

const invoiceColumns = (statuses: StatusOption[] | undefined, withCustomer = true): Column<InvoiceListItem>[] => [
  {
    id: 'number',
    header: 'Invoice',
    primary: true,
    hideable: false,
    sortKey: 'number',
    cell: (i) => (
      <span className={styles.person}>
        <Link className={styles.link} to={`/invoices/${i.id}`}>{i.number ?? 'Draft'}</Link>
        {withCustomer && <span className={styles.meta}>{i.customerName}</span>}
      </span>
    ),
  },
  { id: 'status', header: 'Status', sortKey: 'status', cell: (i) => <Badge variant={INVOICE_BADGE[i.status]}>{invoiceStatusName(statuses, i.status)}</Badge> },
  { id: 'order', header: 'Order', phone: 'hidden', cell: (i) => i.orderNumber },
  { id: 'invoiceDate', header: 'Date', phone: 'plain', sortKey: 'invoiceDate', cell: (i) => <span className={styles.nowrap}>{formatDate(i.invoiceDate)}</span> },
  { id: 'grandTotal', header: 'Total', phone: 'amount', sortKey: 'grandTotal', money: (i) => i.grandTotal },
  { id: 'balance', header: 'Balance', money: (i) => i.balance },
  { id: 'dueDate', header: 'Due', sortKey: 'dueDate', cell: (i) => <span className={styles.nowrap}>{formatDate(i.dueDate)}</span> },
]

/** Invoices (task 4.1, spec §10). Invoices are made from an order ("Make invoice"), so there is no "New" button here. */
export function InvoicesPage() {
  const canExport = usePermission(SCREENS.invoices, 'export')
  const who = useWho()
  const canCreate = usePermission(SCREENS.invoices, 'create')
  const canSeeOrders = usePermission(SCREENS.orders)
  const [tallyOpen, setTallyOpen] = useState(false)
  const list = useListState('billing.invoices', { filters: FILTERS, sort: '-number' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...INVOICES_KEY, 'list', params],
    queryFn: ({ signal }) => getInvoices(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: statuses } = useQuery({ queryKey: INVOICE_STATUSES_KEY, queryFn: ({ signal }) => getInvoiceStatuses(signal) })
  const columns = invoiceColumns(statuses)
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])

  return (
    <>
      <PageHeader title="Invoices" description="GST tax invoices. Make one from an order with “Make invoice”." />
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <Button variant="secondary" size="sm" onClick={() => setTallyOpen(true)}>Export for Tally</Button>}
                {canExport && <ExportButton onExport={() => exportInvoices(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search invoices" placeholder="Invoice no., customer or order" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="">All statuses</option>
              {statuses?.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </Select>
            <DateRange label="Invoice date" from={list.filters.from} to={list.filters.to} onChange={list.setFilters} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the invoices" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Invoices"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(i) => String(i.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No invoice matches" description="Change the search or filters." />
                  ) : (
                    <State title="No invoices yet" description={canCreate ? 'Open an order whose goods are ready and choose Make invoice.' : `Invoices are made from an order by ${who(SCREENS.invoices, 'create')}.`} action={canCreate && canSeeOrders && <Button asChild variant="primary"><Link to="/orders">Open orders</Link></Button>} />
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
      {tallyOpen && <TallyExportDialog onClose={() => setTallyOpen(false)} />}
    </>
  )
}

/** The invoices of one order or one customer (their Invoices tab). */
export function InvoicesPanel({ orderId, customerId }: { orderId?: number; customerId?: number }) {
  const canCreate = usePermission(SCREENS.invoices, 'create')
  const who = useWho()
  const params = {
    sort: '-number', search: '', status: '', from: '', to: '', orderId: orderId ? String(orderId) : '', customerId: customerId ? String(customerId) : '', page: 1, pageSize: 100,
  }
  const { data, isPending, isLoadingError: isError } = useQuery({ queryKey: [...INVOICES_KEY, 'list', params], queryFn: ({ signal }) => getInvoices(params, signal) })
  const { data: statuses } = useQuery({ queryKey: INVOICE_STATUSES_KEY, queryFn: ({ signal }) => getInvoiceStatuses(signal) })
  if (isError) return <State kind="error" title="Could not load the invoices" />
  const first = data?.items[0]
  return (
    <div className={styles.stack}>
      <DataTable
        caption="Invoices"
        columns={invoiceColumns(statuses, !customerId).filter((c) => c.id !== (orderId ? 'order' : 'invoiceDate'))} // one less, so Due fits beside the summary
        data={data?.items ?? []}
        getRowId={(i) => String(i.id)}
        loading={isPending}
        empty={
          <State
            title={canCreate ? 'No invoices yet' : 'No invoices you can open'}
            description={!canCreate ? `Invoices are made by ${who(SCREENS.invoices, 'create')}.` : orderId ? 'Use Make invoice once the goods are ready.' : 'Open an order whose goods are ready and choose Make invoice.'}
          />
        }
      />
      <FirstShown data={data} to={`/invoices?search=${encodeURIComponent((orderId ? first?.orderNumber : first?.customerName) ?? '')}`} />
    </div>
  )
}
