import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Clock, IndianRupee, Printer, TriangleExclamationPoint } from 'lucide-react'
import {
  Button, Card, CardBody, Checkbox, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, StatCard, State, Toolbar, filtersOn, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatDate, formatINR } from '../../shared/lib/format'
import { SCREENS, usePermission } from '../auth/permissions'
import { exportPayables, getPayables, PAYABLES_KEY, type PayablesRow, type PayablesTotals } from './payablesApi'
import { PaySupplierDialog } from './PayablesDialogs'
import styles from '../../shared/ui/page.module.css'
import own from '../collections/Collections.module.css'

const FILTERS = { overdueOnly: '' }

const BUCKETS: { id: Exclude<keyof PayablesTotals, 'total'>; header: string }[] = [
  { id: 'notDue', header: 'Not due' },
  { id: 'days1To30', header: '1–30 days' },
  { id: 'days31To60', header: '31–60 days' },
  { id: 'days61To90', header: '61–90 days' },
  { id: 'over90', header: 'Over 90' },
]

/** Screen column → the server's export column keys (Application/Purchase PayablesExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  supplier: ['supplier', 'bills', 'oldestDue'],
  notDue: ['notDue'],
  days1To30: ['days1To30'],
  days31To60: ['days31To60'],
  days61To90: ['days61To90'],
  over90: ['over90'],
  total: ['total'],
}

const amount = (value: number) => (value === 0 ? '—' : formatINR(value))

/** Payables (task 4.3, spec §10): what we owe each supplier, in age groups counted from the due date. */
export function PayablesPage() {
  const canExport = usePermission(SCREENS.payables, 'export')
  const canPrint = usePermission(SCREENS.payables, 'print')
  const canPay = usePermission(SCREENS.supplierPayments, 'create')
  const canSeeBills = usePermission(SCREENS.supplierBills)
  const [paying, setPaying] = useState<number | null>(null)
  const list = useListState('billing.payables', { filters: FILTERS, sort: '-total' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const request = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...PAYABLES_KEY, 'list', request],
    queryFn: ({ signal }) => getPayables(request, signal),
    placeholderData: keepPreviousData,
  })

  const columns: Column<PayablesRow>[] = [
    {
      id: 'supplier',
      header: 'Supplier',
      primary: true,
      hideable: false,
      sortKey: 'supplier',
      cell: (r) => (
        <span className={styles.person}>
          <Link className={styles.link} to={`/supplier-bills?supplierId=${r.supplierId}`}>{r.supplier}</Link>
          <span className={styles.meta}>{`${r.bills} bill${r.bills === 1 ? '' : 's'} · oldest due ${formatDate(r.oldestDue)}`}</span>
        </span>
      ),
    },
    ...BUCKETS.map((b): Column<PayablesRow> => ({ id: b.id, header: b.header, sortKey: b.id, align: 'end', cell: (r) => amount(r[b.id]) })),
    { id: 'total', header: 'Total owed', phone: 'amount', sortKey: 'total', align: 'end', cell: (r) => <strong>{formatINR(r.total)}</strong> },
    {
      id: 'actions',
      header: '',
      hideable: false,
      align: 'end',
      cell: (r) => (
        <span className={`${styles.nowrap} ${own.noPrint}`}>
          {canPay && <Button variant="ghost" size="sm" iconOnly icon={<IndianRupee />} aria-label={`Pay ${r.supplier}`} title="Pay supplier" onClick={() => setPaying(r.supplierId)} />}
        </span>
      ),
    },
  ]
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])
  const t = data?.totals

  return (
    <>
      <PageHeader
        title="Payables"
        description="Money we owe each supplier, grouped by days past the due date."
        actions={canPrint && <Button variant="secondary" icon={<Printer />} onClick={() => window.print()}>Print</Button>}
      />
      {t && t.total > 0 && (
        <div className={own.stats}>
          <StatCard icon={<IndianRupee />} label="Total owed" value={formatINR(t.total, { whole: true })} footnote={`${formatINR(t.notDue, { whole: true })} not due yet`} />
          <StatCard icon={<Clock />} label="Overdue" tone="warn" value={formatINR(t.total - t.notDue, { whole: true })} footnote={`${formatINR(t.days1To30, { whole: true })} up to 30 days late`} />
          <StatCard icon={<TriangleExclamationPoint />} label="Over 60 days late" tone="bad" value={formatINR(t.days61To90 + t.over90, { whole: true })} footnote={`${formatINR(t.over90, { whole: true })} over 90 days`} />
        </div>
      )}
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportPayables(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search suppliers" placeholder="Supplier name" value={list.search} onChange={list.setSearch} />
            <Checkbox label="Overdue only" checked={list.filters.overdueOnly === 'true'} onChange={(e) => list.setFilters({ overdueOnly: e.target.checked ? 'true' : '' })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the payables" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Payables by supplier"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(r) => String(r.supplierId)}
                loading={isPending}
                empty={
                  list.isFiltered
                    ? <State title="No supplier matches" description="Change the search or filters." />
                    : <State title="Nothing is owed" description="A supplier bill shows here until it is paid." action={canSeeBills && <Button asChild variant="primary"><Link to="/supplier-bills">Open supplier bills</Link></Button>} />
                }
              />
              {data && data.total > 0 && (
                <Pagination page={list.page} pageSize={list.pageSize} total={data.total} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} />
              )}
            </>
          )}
        </CardBody>
      </Card>
      {paying !== null && <PaySupplierDialog supplierId={paying} onClose={() => setPaying(null)} />}
    </>
  )
}
