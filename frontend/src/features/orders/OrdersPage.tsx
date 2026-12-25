import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Toolbar, filtersOn,
  type Column,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { useListState } from '../../shared/hooks/useListState'
import { FirstShown } from '../../shared/records/FirstShown'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import styles from '../../shared/ui/page.module.css'
import {
  exportOrders, getOrderOptions, getOrders, ORDER_BADGE, ORDER_OPTIONS_KEY, orderStatusName, ORDERS_KEY, type OrderListItem, type OrderOptions,
} from './ordersApi'

const FILTERS = { status: 'all', assignedToId: '', due: '' }

/** Screen column → the server's export column keys (Application/Sales SalesOrderExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'customerName', 'quotationNumber'],
  status: ['status'],
  total: ['grandTotal', 'advanceRequired'],
  orderDate: ['orderDate'],
  promisedDate: ['promisedDate'],
  assignedTo: ['assignedTo'],
}

const orderColumns = (options: OrderOptions | undefined): Column<OrderListItem>[] => [
  {
    id: 'number',
    header: 'Order',
    primary: true,
    hideable: false,
    sortKey: 'number',
    cell: (o) => (
      <span className={styles.person}>
        <Link className={styles.link} to={`/orders/${o.id}`}>{o.customerName}</Link>
        <span className={styles.meta}>{o.number} · {o.quotationNumber}</span>
      </span>
    ),
  },
  { id: 'status', header: 'Status', sortKey: 'status', cell: (o) => <Badge variant={ORDER_BADGE[o.status]}>{orderStatusName(options, o.status)}</Badge> },
  { id: 'total', header: 'Total', phone: 'amount', sortKey: 'grandTotal', money: (o) => o.grandTotal },
  { id: 'orderDate', header: 'Date', phone: 'plain', sortKey: 'orderDate', cell: (o) => <span className={styles.nowrap}>{formatDate(o.orderDate)}</span> },
  {
    id: 'promisedDate',
    header: 'Promised',
    sortKey: 'promisedDate',
    cell: (o) => (
      <span className={styles.nowrap}>
        {formatDate(o.promisedDate)} {o.isLate && <Badge variant="bad">Late</Badge>}
      </span>
    ),
  },
  { id: 'assignedTo', header: 'Salesperson', phone: 'plain', value: (o) => o.assignedTo ?? '' },
]

/**
 * Orders (task 2.2, spec §6). Orders are made from a quotation (Customer said yes on its page), so there is no
 * "New order" button. Filters: status, salesperson, due this week, late. Standard list kit.
 */
export function OrdersPage() {
  const canSeeInvoices = usePermission(SCREENS.invoices, 'view')
  const canExport = usePermission(SCREENS.orders, 'export')
  const who = useWho()
  const canCreate = usePermission(SCREENS.orders, 'create')
  const canSeeQuotations = usePermission(SCREENS.quotations)
  const list = useListState('sales.orders', { filters: FILTERS, sort: '-number' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...ORDERS_KEY, 'list', params],
    queryFn: ({ signal }) => getOrders(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: ORDER_OPTIONS_KEY, queryFn: ({ signal }) => getOrderOptions(signal) })

  const columns = orderColumns(options)
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])

  return (
    <>
      <PageHeader title="Orders" description="Confirmed orders with their advance and promised delivery date. Make one from a quotation the customer said yes to." />
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportOrders(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search orders" placeholder="Customer, order or quotation no." value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="all">All statuses</option>
              {options?.statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
              <option value="WaitingAdvance">Waiting for advance</option>
              {canSeeInvoices && <option value="ToBill">Not yet invoiced</option>}
            </Select>
            <Select aria-label="Due" value={list.filters.due} onChange={(e) => list.setFilters({ due: e.target.value })}>
              <option value="">Any delivery date</option>
              <option value="week">Due this week</option>
              <option value="late">Late</option>
            </Select>
            {options?.canAssign && (
              <Select aria-label="Salesperson" value={list.filters.assignedToId} onChange={(e) => list.setFilters({ assignedToId: e.target.value })}>
                <option value="">Everyone</option>
                {options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the orders" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Orders"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(o) => String(o.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No order matches" description="Change the search or filters." />
                  ) : (
                    <State title="No orders yet" description={canCreate ? 'Open the quotation and choose Customer said yes.' : `Orders are made from a quotation by ${who(SCREENS.orders, 'create')}.`} action={canCreate && canSeeQuotations && <Button asChild variant="primary"><Link to="/quotations">Open quotations</Link></Button>} />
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
    </>
  )
}

/** The Orders tab on the customer page: that customer's orders, newest first. */
export function PartyOrders({ customerId }: { customerId: number }) {
  const canCreate = usePermission(SCREENS.orders, 'create')
  const who = useWho()
  const params = { ...FILTERS, sort: '-number', search: '', customerId: String(customerId), page: 1, pageSize: 100 }
  const { data: options } = useQuery({ queryKey: ORDER_OPTIONS_KEY, queryFn: ({ signal }) => getOrderOptions(signal) })
  const { data, isPending, isLoadingError: isError } = useQuery({ queryKey: [...ORDERS_KEY, 'list', params], queryFn: ({ signal }) => getOrders(params, signal) })
  const columns: Column<OrderListItem>[] = [
    { id: 'number', header: 'Order', primary: true, cell: (o) => <Link className={styles.link} to={`/orders/${o.id}`}>{o.number}</Link> },
    ...orderColumns(options).filter((c) => c.id !== 'number' && c.id !== 'assignedTo'),
  ]
  if (isError) return <State kind="error" title="Could not load the orders" />
  return (
    <div className={styles.stack}>
      <DataTable
        caption="Orders"
        columns={columns}
        data={data?.items ?? []}
        getRowId={(o) => String(o.id)}
        loading={isPending}
        empty={<State title="No orders yet" description={canCreate ? 'Open the quotation and choose Customer said yes.' : `Orders are made from a quotation by ${who(SCREENS.orders, 'create')}.`} />}
      />
      <FirstShown data={data} to={`/orders?search=${encodeURIComponent(data?.items[0]?.customerName ?? '')}`} />
    </div>
  )
}
