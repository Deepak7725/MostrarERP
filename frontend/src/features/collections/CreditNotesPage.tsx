import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, Input, PageHeader, Pagination, SearchInput, Select, State, Toolbar, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatDate, formatINR } from '../../shared/lib/format'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { CREDIT_NOTE_BADGE, CREDIT_NOTES_KEY, exportCreditNotes, getCreditNotes, type CreditNoteListItem } from './collectionsApi'
import styles from '../quotations/Quotations.module.css'

const FILTERS = { status: '', from: '', to: '' }

/** Screen column → the server's export column keys (Application/Sales CreditNoteExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'customerName'],
  status: ['status'],
  invoice: ['invoiceNumber'],
  noteDate: ['noteDate'],
  reason: ['reason'],
  grandTotal: ['grandTotal'],
}

const columns: Column<CreditNoteListItem>[] = [
  {
    id: 'number',
    header: 'Credit note',
    primary: true,
    hideable: false,
    sortKey: 'number',
    cell: (n) => (
      <span className={styles.person}>
        <Link className={styles.link} to={`/credit-notes/${n.id}`}>{n.number}</Link>
        <span className={styles.meta}>{n.customerName}</span>
      </span>
    ),
  },
  { id: 'status', header: 'Status', sortKey: 'status', cell: (n) => <Badge variant={CREDIT_NOTE_BADGE[n.status]}>{n.status}</Badge> },
  { id: 'invoice', header: 'Invoice', cell: (n) => <Link className={styles.link} to={`/invoices/${n.invoiceId}`}>{n.invoiceNumber}</Link> },
  { id: 'noteDate', header: 'Date', sortKey: 'noteDate', cell: (n) => <span className={styles.nowrap}>{formatDate(n.noteDate)}</span> },
  { id: 'reason', header: 'Reason', cell: (n) => n.reason },
  { id: 'grandTotal', header: 'Total', sortKey: 'grandTotal', align: 'end', cell: (n) => formatINR(n.grandTotal) },
]

/** Credit notes (task 4.2, spec §10). They are made from an invoice ("Make credit note"), so there is no "New" button here. */
export function CreditNotesPage() {
  const canExport = usePermission(SCREENS.creditNotes, 'export')
  const who = useWho()
  const canCreate = usePermission(SCREENS.creditNotes, 'create')
  const canSeeInvoices = usePermission(SCREENS.invoices)
  const list = useListState('billing.creditNotes', { filters: FILTERS, sort: '-number' })
  const query = { sort: list.sort, search: list.search, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...CREDIT_NOTES_KEY, 'list', params],
    queryFn: ({ signal }) => getCreditNotes(params, signal),
    placeholderData: keepPreviousData,
  })
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])

  return (
    <>
      <PageHeader title="Credit notes" description="Amounts credited back on raised invoices. Make one from the invoice with “Make credit note”." />
      <Card>
        <CardBody>
          <Toolbar
            actions={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportCreditNotes(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search credit notes" placeholder="Credit note no., customer, invoice or reason" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="">All statuses</option>
              <option value="Issued">Issued</option>
              <option value="Cancelled">Cancelled</option>
            </Select>
            <Input type="date" aria-label="From date" value={list.filters.from} onChange={(e) => list.setFilters({ from: e.target.value })} />
            <Input type="date" aria-label="To date" value={list.filters.to} onChange={(e) => list.setFilters({ to: e.target.value })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the credit notes" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Credit notes"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(n) => String(n.id)}
                loading={isPending}
                empty={
                  list.isFiltered
                    ? <State title="No credit note matches" description="Change the search or filters." />
                    : <State title="No credit notes yet" description={canCreate ? 'Open a raised invoice and choose Make credit note.' : `Credit notes are made from an invoice by ${who(SCREENS.creditNotes, 'create')}.`} action={canCreate && canSeeInvoices && <Button asChild variant="primary"><Link to="/invoices">Open invoices</Link></Button>} />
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
