import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, Notice, PageHeader, Pagination, SearchInput, Select, State, Toolbar, filtersOn, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatDate } from '../../shared/lib/format'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  exportPurchaseOrders, getPurchaseOrderOptions, getPurchaseOrders, PO_STATUS_BADGE, poStatusName, PURCHASE_ORDER_OPTIONS_KEY, PURCHASE_ORDERS_KEY,
  type PurchaseOrderListItem, type PurchaseOrderOptions,
} from './purchaseApi'
import styles from '../../shared/ui/page.module.css'

const FILTERS = { status: '', supplierId: '' }

/** Screen column → the server's export column keys (Application/Purchase PurchaseOrderExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'supplier'],
  status: ['status'],
  total: ['grandTotal'],
  poDate: ['poDate'],
  expectedDate: ['expectedDate'],
}

function columnsFor(options: PurchaseOrderOptions | undefined, showSupplier: boolean): Column<PurchaseOrderListItem>[] {
  return [
    {
      id: 'number',
      header: 'Purchase order',
      primary: true,
      hideable: false,
      sortKey: 'number',
      cell: (p) => (
        <span className={styles.person}>
          <Link className={styles.link} to={`/purchase-orders/${p.id}`}>{p.number}</Link>
          {showSupplier && <span className={styles.meta}>{p.supplier}</span>}
        </span>
      ),
    },
    { id: 'status', header: 'Status', sortKey: 'status', cell: (p) => <Badge variant={PO_STATUS_BADGE[p.status]}>{poStatusName(options, p.status)}</Badge> },
    // The API leaves the total out for people without See cost, so the column goes too.
    ...(options?.canSeeCost
      ? [{ id: 'total', header: 'Total', phone: 'amount' as const, sortKey: 'grandTotal', money: (p: PurchaseOrderListItem) => p.grandTotal }]
      : []),
    { id: 'poDate', header: 'Date', phone: 'plain', sortKey: 'poDate', cell: (p) => <span className={styles.nowrap}>{formatDate(p.poDate)}</span> },
    { id: 'expectedDate', header: 'Expected', sortKey: 'expectedDate', cell: (p) => (p.expectedDate ? <span className={styles.nowrap}>{formatDate(p.expectedDate)}</span> : '—') },
  ]
}

/** Purchase orders (task 3.2, spec §8). Standard list kit (server search, sort, paging, columns, Export). */
export function PurchaseOrdersPage() {
  const canCreate = usePermission(SCREENS.purchaseOrders, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.purchaseOrders, 'export')
  const canApprove = usePermission(SCREENS.purchaseOrders, 'approve')
  const navigate = useNavigate()
  const list = useListState('purchase.orders', { filters: FILTERS, sort: '-number' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...PURCHASE_ORDERS_KEY, 'list', params],
    queryFn: ({ signal }) => getPurchaseOrders(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: PURCHASE_ORDER_OPTIONS_KEY, queryFn: ({ signal }) => getPurchaseOrderOptions(signal) })
  const waiting = useQuery({
    queryKey: [...PURCHASE_ORDERS_KEY, 'waiting'],
    queryFn: ({ signal }) => getPurchaseOrders({ ...FILTERS, sort: '-number', search: '', status: 'PendingApproval', page: 1, pageSize: 1 }, signal),
    enabled: canApprove,
  })

  const columns = columnsFor(options, true)
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])
  const add = canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/purchase-orders/new')}>New purchase order</Button>
  const waitingCount = waiting.data?.total ?? 0

  return (
    <>
      <PageHeader title="Purchase orders" description="Orders to suppliers. Above your approval limit, the Owner approves first." actions={add} />
      <Card>
        <CardBody>
          {waitingCount > 0 && list.filters.status !== 'PendingApproval' && (
            <Notice tone="info">
              {waitingCount} purchase {waitingCount === 1 ? 'order waits' : 'orders wait'} for approval.{' '}
              <Button variant="ghost" size="sm" onClick={() => list.setFilters({ status: 'PendingApproval' })}>Show them</Button>
            </Notice>
          )}
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportPurchaseOrders(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search purchase orders" placeholder="PO number or supplier" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="">All statuses</option>
              {options?.statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </Select>
            <Select aria-label="Supplier" value={list.filters.supplierId} onChange={(e) => list.setFilters({ supplierId: e.target.value })}>
              <option value="">All suppliers</option>
              {options?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the purchase orders" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Purchase orders"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(p) => String(p.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No purchase order matches" description="Change the search or filters." />
                  ) : (
                    <State title="No purchase orders yet" description={canCreate ? 'Make the first order to a supplier.' : `Purchase orders are made by ${who(SCREENS.purchaseOrders, 'create')}.`} action={add} />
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

/** A supplier's purchase orders, newest first (the table on the supplier page). */
export function PurchaseOrdersPanel({ supplierId }: { supplierId: number }) {
  const navigate = useNavigate()
  const canCreate = usePermission(SCREENS.purchaseOrders, 'create')
  const who = useWho()
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...PURCHASE_ORDERS_KEY, 'supplier', supplierId],
    queryFn: ({ signal }) => getPurchaseOrders({ ...FILTERS, supplierId: String(supplierId), sort: '-number', search: '', page: 1, pageSize: 50 }, signal),
  })
  const { data: options } = useQuery({ queryKey: PURCHASE_ORDER_OPTIONS_KEY, queryFn: ({ signal }) => getPurchaseOrderOptions(signal) })
  const canAdd = canCreate && options?.suppliers.find((s) => s.id === supplierId)?.isActive === true
  const columns = columnsFor(options, false)
  if (isError) return <State kind="error" title="Could not load the purchase orders" action={<Button onClick={() => void refetch()}>Try again</Button>} />
  return (
    <DataTable
      caption="Purchase orders of this supplier"
      columns={columns}
      data={data?.items ?? []}
      getRowId={(p) => String(p.id)}
      loading={isPending}
      empty={<State title="No purchase orders yet" description={canAdd ? 'Make the first order to this supplier.' : canCreate ? 'Orders to this supplier show here.' : `Purchase orders are made by ${who(SCREENS.purchaseOrders, 'create')}.`}
        action={canAdd && <Button variant="primary" icon={<Plus />} onClick={() => void navigate(`/purchase-orders/new?supplierId=${supplierId}`)}>New purchase order</Button>} />}
    />
  )
}
