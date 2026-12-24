import { useEffect } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, Input, PageHeader, Pagination, SearchInput, Select, State, Toolbar, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatDate, formatINR } from '../../shared/lib/format'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  BILL_OPTIONS_KEY, BILL_STATUS_BADGE, BILL_STATUS_NAME, BILLS_KEY, exportBills, getBillOptions, getBills, type SupplierBillListItem,
} from './payablesApi'
import styles from '../quotations/Quotations.module.css'

const FILTERS = { status: '', supplierId: '', from: '', to: '' }

/** Screen column → the server's export column keys (Application/Purchase SupplierBillExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  billNo: ['supplier', 'billNo'],
  status: ['status'],
  billDate: ['billDate'],
  dueDate: ['dueDate'],
  goodsReceipt: ['goodsReceipt'],
  grandTotal: ['grandTotal'],
  balance: ['balance'],
}

const columns: Column<SupplierBillListItem>[] = [
  {
    id: 'billNo',
    header: 'Bill',
    primary: true,
    hideable: false,
    sortKey: 'billNo',
    cell: (b) => (
      <span className={styles.person}>
        <Link className={styles.link} to={`/supplier-bills/${b.id}`}>{b.billNo}</Link>
        <span className={styles.meta}>{b.supplier}</span>
      </span>
    ),
  },
  { id: 'status', header: 'Status', sortKey: 'status', cell: (b) => <Badge variant={BILL_STATUS_BADGE[b.status]}>{BILL_STATUS_NAME[b.status]}</Badge> },
  { id: 'billDate', header: 'Bill date', sortKey: 'billDate', cell: (b) => <span className={styles.nowrap}>{formatDate(b.billDate)}</span> },
  { id: 'dueDate', header: 'Due', sortKey: 'dueDate', cell: (b) => <span className={styles.nowrap}>{formatDate(b.dueDate)}</span> },
  { id: 'goodsReceipt', header: 'Goods receipt', cell: (b) => b.goodsReceiptNumber ?? '—' },
  { id: 'grandTotal', header: 'Total', sortKey: 'grandTotal', align: 'end', cell: (b) => formatINR(b.grandTotal) },
  { id: 'balance', header: 'Balance', sortKey: 'balance', align: 'end', cell: (b) => formatINR(b.balance) },
]

/** Supplier bills (task 4.3, spec §10). `?supplierId=` (from Payables) starts the list on one supplier's unpaid bills. */
export function SupplierBillsPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const canCreate = usePermission(SCREENS.supplierBills, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.supplierBills, 'export')
  const list = useListState('billing.supplierBills', { filters: FILTERS, sort: '-billDate' })
  const { setFilters } = list
  useEffect(() => {
    const supplierId = params.get('supplierId')
    if (supplierId) {
      setFilters({ supplierId, status: 'unpaid' })
      setParams({}, { replace: true })
    }
  }, [params, setParams, setFilters])
  const { data: options } = useQuery({ queryKey: BILL_OPTIONS_KEY, queryFn: ({ signal }) => getBillOptions(signal) })
  const query = { sort: list.sort, search: list.search, ...list.filters }
  const request = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...BILLS_KEY, 'list', request],
    queryFn: ({ signal }) => getBills(request, signal),
    placeholderData: keepPreviousData,
  })
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])

  const add = canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/supplier-bills/new')}>Add bill</Button>
  return (
    <>
      <PageHeader
        title="Supplier bills"
        description="What suppliers have billed us and what is still to pay."
        actions={add}
      />
      <Card>
        <CardBody>
          <Toolbar
            actions={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportBills(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search bills" placeholder="Bill number or supplier" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="">All statuses</option>
              <option value="unpaid">Unpaid (Open and Part paid)</option>
              <option value="Open">Open</option>
              <option value="PartPaid">Part paid</option>
              <option value="Paid">Paid</option>
              <option value="Cancelled">Cancelled</option>
            </Select>
            <Select aria-label="Supplier" value={list.filters.supplierId} onChange={(e) => list.setFilters({ supplierId: e.target.value })}>
              <option value="">All suppliers</option>
              {options?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Input type="date" aria-label="From date" value={list.filters.from} onChange={(e) => list.setFilters({ from: e.target.value })} />
            <Input type="date" aria-label="To date" value={list.filters.to} onChange={(e) => list.setFilters({ to: e.target.value })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the supplier bills" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Supplier bills"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(b) => String(b.id)}
                loading={isPending}
                empty={
                  list.isFiltered
                    ? <State title="No bill matches" description="Change the search or filters." />
                    : <State title="No supplier bills yet" description={canCreate ? 'Add a bill from a goods receipt or type one in.' : `Bills are added by ${who(SCREENS.supplierBills, 'create')}.`} action={add} />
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
