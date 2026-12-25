import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Toolbar, filtersOn,
  type Column,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { useListState } from '../../shared/hooks/useListState'
import { FirstShown } from '../../shared/records/FirstShown'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  docNo, exportQuotations, getQuotationOptions, getQuotations, QUOTATION_OPTIONS_KEY, QUOTATIONS_KEY, STATUS_BADGE, statusName, type QuotationListItem,
} from './quotationsApi'
import styles from './Quotations.module.css'
import page from '../../shared/ui/page.module.css'

/**
 * Quotations (task 1.8, spec §5). Current versions by default (Revised ones under "All"); a "Waiting for approval" chip
 * for people who approve discounts (decided 25 Nov 2026, until the alert bell of task 1.11). Standard list kit.
 */
export function QuotationsPage() {
  const canCreate = usePermission(SCREENS.quotations, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.quotations, 'export')
  const navigate = useNavigate()
  const list = useListState('sales.quotations', { filters: FILTERS, sort: '-number' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...QUOTATIONS_KEY, 'list', params],
    queryFn: ({ signal }) => getQuotations(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: QUOTATION_OPTIONS_KEY, queryFn: ({ signal }) => getQuotationOptions(signal) })
  const waiting = useQuery({
    queryKey: [...QUOTATIONS_KEY, 'waiting'],
    queryFn: ({ signal }) => getQuotations({ ...FILTERS, sort: '-number', search: '', status: 'PendingApproval', page: 1, pageSize: 1 }, signal),
    enabled: options?.canApprove === true,
  })

  const columns: Column<QuotationListItem>[] = [
    {
      id: 'number',
      header: 'Quotation',
      primary: true,
      hideable: false,
      sortKey: 'number',
      cell: (q) => (
        <span className={page.person}>
          <Link className={page.link} to={`/quotations/${q.id}`}>{q.partyName}</Link>
          <span className={page.meta}>{docNo(q)}{q.isLead ? ' · lead' : ''}</span>
        </span>
      ),
    },
    { id: 'status', header: 'Status', sortKey: 'status', cell: (q) => <Badge variant={STATUS_BADGE[q.status]}>{statusName(options, q.status)}</Badge> },
    { id: 'total', header: 'Total', phone: 'amount', sortKey: 'grandTotal', money: (q) => q.grandTotal },
    { id: 'quoteDate', header: 'Date', phone: 'plain', sortKey: 'quoteDate', cell: (q) => <span className={page.nowrap}>{formatDate(q.quoteDate)}</span> },
    { id: 'validTill', header: 'Valid till', sortKey: 'validTill', cell: (q) => <span className={page.nowrap}>{formatDate(q.validTill)}</span> },
    { id: 'assignedTo', header: 'Salesperson', phone: 'plain', value: (q) => q.assignedTo ?? '' },
  ]
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])
  const add = canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/quotations/new')}>New quotation</Button>
  const waitingCount = waiting.data?.total ?? 0

  return (
    <>
      <PageHeader title="Quotations" description="Quotes for leads and customers, with versions, discounts and GST." actions={add} />
      <Card>
        <CardBody>
          {waitingCount > 0 && list.filters.status !== 'PendingApproval' && (
            <div className={styles.chips}>
              <Button variant="secondary" size="sm" onClick={() => list.setFilters({ status: 'PendingApproval' })}>
                Waiting for approval ({waitingCount})
              </Button>
            </div>
          )}
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportQuotations(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search quotations" placeholder="Customer, lead or quotation no." value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="current">Current versions</option>
              {options?.statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
              <option value="all">All versions</option>
            </Select>
            {options?.canAssign && (
              <Select aria-label="Salesperson" value={list.filters.assignedToId} onChange={(e) => list.setFilters({ assignedToId: e.target.value })}>
                <option value="">Everyone</option>
                {options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the quotations" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Quotations"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(q) => String(q.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No quotation matches" description="Change the search or filters." />
                  ) : (
                    <State title="No quotations yet" description={canCreate ? 'Make one from a lead, a customer or here.' : `Quotations are made by ${who(SCREENS.quotations, 'create')}.`} action={add} />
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

const FILTERS = { status: 'current', assignedToId: '' }

/** Screen column → the server's export column keys (Application/Sales QuotationExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'versionNumber', 'partyName'],
  status: ['status'],
  total: ['grandTotal'],
  quoteDate: ['quoteDate'],
  validTill: ['validTill'],
  assignedTo: ['assignedTo'],
}

/**
 * The Quotations tab on a lead or Customer 360 page: that party's current quotations, newest first, and a New
 * quotation button that opens the editor for them (not for a Won or Lost lead: quote the customer instead).
 */
export function PartyQuotations({ customerId, leadId, open = true }: { customerId?: number; leadId?: number; open?: boolean }) {
  const canCreate = usePermission(SCREENS.quotations, 'create') && open
  const who = useWho()
  const navigate = useNavigate()
  const params = {
    ...FILTERS, sort: '-number', search: '', customerId: customerId ? String(customerId) : '', leadId: leadId ? String(leadId) : '', page: 1, pageSize: 50,
  }
  const { data: options } = useQuery({ queryKey: QUOTATION_OPTIONS_KEY, queryFn: ({ signal }) => getQuotationOptions(signal) })
  const { data, isPending, isLoadingError: isError } = useQuery({ queryKey: [...QUOTATIONS_KEY, 'list', params], queryFn: ({ signal }) => getQuotations(params, signal) })
  const target = customerId ? `customerId=${customerId}` : `leadId=${leadId}`
  const columns: Column<QuotationListItem>[] = [
    {
      id: 'number',
      header: 'Quotation',
      primary: true,
      cell: (q) => <Link className={page.link} to={`/quotations/${q.id}`}>{docNo(q)}</Link>,
    },
    { id: 'status', header: 'Status', cell: (q) => <Badge variant={STATUS_BADGE[q.status]}>{statusName(options, q.status)}</Badge> },
    { id: 'total', header: 'Total', phone: 'amount', money: (q) => q.grandTotal },
    { id: 'quoteDate', header: 'Date', phone: 'plain', cell: (q) => <span className={page.nowrap}>{formatDate(q.quoteDate)}</span> },
  ]
  if (isError) return <State kind="error" title="Could not load the quotations" />
  return (
    <div className={page.stack}>
      {canCreate && (
        <div className={styles.dialogActions}>
          <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => void navigate(`/quotations/new?${target}`)}>New quotation</Button>
        </div>
      )}
      <DataTable
        caption="Quotations"
        columns={columns}
        data={data?.items ?? []}
        getRowId={(q) => String(q.id)}
        loading={isPending}
        empty={<State title="No quotations yet" description={!open ? undefined : canCreate ? 'Use New quotation to make the first one.' : `Quotations are made by ${who(SCREENS.quotations, 'create')}.`} />}
      />
      <FirstShown data={data} to={`/quotations?search=${encodeURIComponent(data?.items[0]?.partyName ?? '')}`} />
    </div>
  )
}
