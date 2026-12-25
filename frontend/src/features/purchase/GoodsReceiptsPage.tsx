import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Toolbar, filtersOn, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatDate } from '../../shared/lib/format'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  exportGoodsReceipts, getGoodsReceiptOptions, getGoodsReceipts, GOODS_RECEIPT_OPTIONS_KEY, GOODS_RECEIPTS_KEY, GRN_STATUS_BADGE, type GoodsReceiptListItem,
} from './purchaseApi'
import styles from '../../shared/ui/page.module.css'

const FILTERS = { status: '', supplierId: '' }

/** Screen column → the server's export column keys (Application/Purchase GoodsReceiptExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'supplier'],
  status: ['status'],
  purchaseOrder: ['purchaseOrder'],
  invoice: ['supplierInvoiceNo'],
  grnDate: ['grnDate'],
}

const columns: Column<GoodsReceiptListItem>[] = [
  {
    id: 'number',
    header: 'Goods receipt',
    primary: true,
    hideable: false,
    sortKey: 'number',
    cell: (g) => (
      <span className={styles.person}>
        <Link className={styles.link} to={`/goods-receipts/${g.id}`}>{g.number}</Link>
        <span className={styles.meta}>{g.supplier}</span>
      </span>
    ),
  },
  { id: 'status', header: 'Status', sortKey: 'status', cell: (g) => <Badge variant={GRN_STATUS_BADGE[g.status]}>{g.status}</Badge> },
  { id: 'purchaseOrder', header: 'Purchase order', cell: (g) => g.purchaseOrderNumber ?? 'Direct' },
  { id: 'invoice', header: 'Supplier invoice', cell: (g) => g.supplierInvoiceNo ?? '—' },
  { id: 'grnDate', header: 'Date', phone: 'plain', sortKey: 'grnDate', cell: (g) => <span className={styles.nowrap}>{formatDate(g.grnDate)}</span> },
]

/** Goods receipts (task 3.3, spec §8). Standard list kit (server search, sort, paging, columns, Export). */
export function GoodsReceiptsPage() {
  const canCreate = usePermission(SCREENS.goodsReceipts, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.goodsReceipts, 'export')
  const navigate = useNavigate()
  const list = useListState('purchase.receipts', { filters: FILTERS, sort: '-number' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...GOODS_RECEIPTS_KEY, 'list', params],
    queryFn: ({ signal }) => getGoodsReceipts(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: GOODS_RECEIPT_OPTIONS_KEY, queryFn: ({ signal }) => getGoodsReceiptOptions(signal) })

  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])
  const add = canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/goods-receipts/new')}>New goods receipt</Button>

  return (
    <>
      <PageHeader title="Goods receipts" description="Material that arrived. Posting a receipt puts the accepted quantity into stock." actions={add} />
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportGoodsReceipts(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search goods receipts" placeholder="GRN number, supplier or invoice" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="">All statuses</option>
              <option value="Draft">Draft</option>
              <option value="Posted">Posted</option>
            </Select>
            <Select aria-label="Supplier" value={list.filters.supplierId} onChange={(e) => list.setFilters({ supplierId: e.target.value })}>
              <option value="">All suppliers</option>
              {options?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the goods receipts" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Goods receipts"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(g) => String(g.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No goods receipt matches" description="Change the search or filters." />
                  ) : (
                    <State title="No goods receipts yet" description={canCreate ? 'Record the first delivery from a supplier.' : `Deliveries are recorded by ${who(SCREENS.goodsReceipts, 'create')}.`} action={add} />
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
