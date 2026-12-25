import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Clock, IndianRupee, MessageCircle, Printer, TriangleExclamationPoint, Wallet } from 'lucide-react'
import {
  Button, Card, CardBody, Checkbox, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, StatCard, State, Toolbar, useToast, filtersOn, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatDate, formatINR } from '../../shared/lib/format'
import { SCREENS, usePermission } from '../auth/permissions'
import { whatsAppLink } from '../quotations/quotationsApi'
import { saveProblem } from '../settings/saveProblem'
import { ReceivePaymentDialog } from './CollectionDialogs'
import { exportOutstanding, getOutstanding, makeReminder, OUTSTANDING_KEY, type OutstandingRow, type OutstandingTotals } from './collectionsApi'
import styles from '../../shared/ui/page.module.css'
import own from './Collections.module.css'

const FILTERS = { overdueOnly: '' }

const BUCKETS: { id: Exclude<keyof OutstandingTotals, 'total' | 'credit'>; header: string }[] = [
  { id: 'notDue', header: 'Not due' },
  { id: 'days1To30', header: '1–30 days' },
  { id: 'days31To60', header: '31–60 days' },
  { id: 'days61To90', header: '61–90 days' },
  { id: 'over90', header: 'Over 90' },
]

/** Screen column → the server's export column keys (Application/Sales OutstandingExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  customerName: ['customerName', 'salesperson', 'invoices', 'oldestDue'],
  notDue: ['notDue'],
  days1To30: ['days1To30'],
  days31To60: ['days31To60'],
  days61To90: ['days61To90'],
  over90: ['over90'],
  total: ['total'],
  credit: ['credit'],
}

const amount = (value: number) => (value === 0 ? '—' : formatINR(value))

/**
 * Outstanding (task 4.2, spec §10): what each customer owes, in age groups counted from the due date, with the sums of all
 * matching customers. Each row has Receive payment and a WhatsApp reminder (the Payment reminder text from Settings → Templates).
 */
export function OutstandingPage() {
  const toast = useToast()
  const canExport = usePermission(SCREENS.outstanding, 'export')
  const canPrint = usePermission(SCREENS.outstanding, 'print')
  const canReceive = usePermission(SCREENS.receipts, 'create')
  const canSeeInvoices = usePermission(SCREENS.invoices)
  const [paying, setPaying] = useState<number | null>(null)
  const list = useListState('billing.outstanding', { filters: FILTERS, sort: '-total' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...OUTSTANDING_KEY, 'list', params],
    queryFn: ({ signal }) => getOutstanding(params, signal),
    placeholderData: keepPreviousData,
  })

  const remind = async (row: OutstandingRow) => {
    // Opened before the request so the browser does not block it as a pop-up.
    const tab = window.open('', '_blank')
    try {
      const reminder = await makeReminder(row.customerId)
      const link = reminder.mobile ? whatsAppLink(reminder.mobile, reminder.text) : null
      if (link && tab) tab.location.href = link
      else {
        tab?.close()
        toast({ tone: 'error', title: 'This customer has no usable mobile number', description: 'Add one on the customer page, then try again.' })
      }
    } catch (err) {
      tab?.close()
      toast({ tone: 'error', title: saveProblem(err, 'reminder').message })
    }
  }

  const columns: Column<OutstandingRow>[] = [
    {
      id: 'customerName',
      header: 'Customer',
      primary: true,
      hideable: false,
      sortKey: 'customerName',
      cell: (r) => (
        <span className={styles.person}>
          <Link className={styles.link} to={`/customers/${r.customerId}`}>{r.customerName}</Link>
          <span className={styles.meta}>{r.oldestDue ? `${r.invoices} invoice${r.invoices === 1 ? '' : 's'} · oldest due ${formatDate(r.oldestDue)}` : 'Nothing owed; has free credit'}</span>
          {r.salesperson && <span className={styles.meta}>{r.salesperson}</span>}
        </span>
      ),
    },
    ...BUCKETS.map((b): Column<OutstandingRow> => ({ id: b.id, header: b.header, sortKey: b.id, align: 'end', cell: (r) => amount(r[b.id]) })),
    { id: 'total', header: 'Total owed', phone: 'amount', sortKey: 'total', align: 'end', cell: (r) => r.total === 0 ? '—' : <strong>{formatINR(r.total)}</strong> },
    { id: 'credit', header: 'Credit', sortKey: 'credit', align: 'end', cell: (r) => amount(r.credit) },
    {
      id: 'actions',
      header: '',
      hideable: false,
      align: 'end',
      cell: (r) => (
        <span className={`${styles.nowrap} ${own.noPrint}`}>
          {canReceive && r.oldestDue && <Button variant="ghost" size="sm" iconOnly icon={<IndianRupee />} aria-label={`Receive payment from ${r.customerName}`} title="Receive payment" onClick={() => setPaying(r.customerId)} />}
          {r.oldestDue && <Button variant="ghost" size="sm" iconOnly icon={<MessageCircle />} aria-label={`Send ${r.customerName} a payment reminder on WhatsApp`} title="WhatsApp reminder" onClick={() => void remind(r)} />}
        </span>
      ),
    },
  ]
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])
  const t = data?.totals

  return (
    <>
      <PageHeader
        title="Outstanding"
        description="Money owed by each customer, grouped by days past the due date."
        actions={canPrint && <Button variant="secondary" icon={<Printer />} onClick={() => window.print()}>Print</Button>}
      />
      {t && (t.total > 0 || t.credit > 0) && (
        <div className={own.stats}>
          <StatCard icon={<IndianRupee />} label="Total owed" value={formatINR(t.total, { whole: true })} footnote={`${formatINR(t.notDue, { whole: true })} not due yet`} />
          <StatCard icon={<Clock />} label="Overdue" tone="warn" value={formatINR(t.total - t.notDue, { whole: true })} footnote={`${formatINR(t.days1To30, { whole: true })} up to 30 days late`} />
          <StatCard icon={<TriangleExclamationPoint />} label="Over 60 days late" tone="bad" value={formatINR(t.days61To90 + t.over90, { whole: true })} footnote={`${formatINR(t.over90, { whole: true })} over 90 days`} />
          <StatCard icon={<Wallet />} label="Customer credit" tone="neutral" value={formatINR(t.credit, { whole: true })} footnote="Use credit sets it on an order or an invoice" />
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
                {canExport && <ExportButton onExport={() => exportOutstanding(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search customers" placeholder="Customer name or code" value={list.search} onChange={list.setSearch} />
            <Checkbox label="Overdue only" checked={list.filters.overdueOnly === 'true'} onChange={(e) => list.setFilters({ overdueOnly: e.target.checked ? 'true' : '' })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the outstanding" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Outstanding by customer"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(r) => String(r.customerId)}
                loading={isPending}
                empty={
                  list.isFiltered
                    ? <State title="No customer matches" description="Change the search or filters." />
                    : <State title="Nothing is owed" description="A raised invoice shows here until it is paid." action={canSeeInvoices && <Button asChild variant="primary"><Link to="/invoices">Open invoices</Link></Button>} />
                }
              />
              {data && data.total > 0 && (
                <Pagination page={list.page} pageSize={list.pageSize} total={data.total} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} />
              )}
            </>
          )}
        </CardBody>
      </Card>
      {paying !== null && <ReceivePaymentDialog customerId={paying} onClose={() => setPaying(null)} />}
    </>
  )
}
