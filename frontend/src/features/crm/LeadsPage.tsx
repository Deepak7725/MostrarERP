import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Toolbar, filtersOn,
  type Column,
} from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { useListState } from '../../shared/hooks/useListState'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  exportLeads, getLeadOptions, getLeads, LEAD_OPTIONS_KEY, LEADS_KEY, STATUS_BADGE, statusName, todayIst, type LeadListItem,
} from './leadsApi'
import styles from './Leads.module.css'

/**
 * Leads (task 1.2, spec §3). One list (no board, decided 20 Nov 2026): open leads by default, a status filter for the
 * rest. Standard list kit: server search, sort and paging, Columns, Export, last filters remembered on this device.
 */
export function LeadsPage() {
  const canCreate = usePermission(SCREENS.leads, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.leads, 'export')
  const navigate = useNavigate()
  const list = useListState('crm.leads', { filters: LEAD_FILTERS, sort: '-createdAtUtc', hidden: LEAD_HIDDEN })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...LEADS_KEY, 'list', params],
    queryFn: ({ signal }) => getLeads(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: LEAD_OPTIONS_KEY, queryFn: ({ signal }) => getLeadOptions(signal) })
  const today = todayIst()

  const columns: Column<LeadListItem>[] = [
    {
      id: 'showroom',
      header: 'Showroom',
      primary: true,
      hideable: false,
      sortKey: 'businessName',
      cell: (l) => (
        <span className={styles.person}>
          <Link className={styles.link} to={`/leads/${l.id}`}>{l.businessName}</Link>
          <span className={styles.meta}>{[l.number, l.city].filter(Boolean).join(' · ')}</span>
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      sortKey: 'status',
      cell: (l) => <Badge variant={STATUS_BADGE[l.status]}>{statusName(options, l.status)}</Badge>,
    },
    {
      id: 'contact',
      header: 'Contact',
      phone: 'plain',
      sortKey: 'contactName',
      cell: (l) => (
        <span className={styles.person}>
          {l.contactName}
          <span className={styles.meta}>{l.mobile}</span>
        </span>
      ),
    },
    { id: 'source', header: 'Source', phone: 'hidden', value: (l) => l.source ?? '' },
    { id: 'assignedTo', header: 'Assigned to', phone: 'plain', value: (l) => l.assignedTo ?? '' },
    {
      id: 'followUp',
      header: 'Next follow-up',
      sortKey: 'nextFollowUpDate',
      cell: (l) =>
        l.nextFollowUpDate ? (
          <span className={l.nextFollowUpDate < today ? styles.overdue : styles.nowrap}>{formatDate(l.nextFollowUpDate)}</span>
        ) : (
          ''
        ),
    },
    {
      id: 'added',
      header: 'Added on',
      phone: 'hidden',
      sortKey: 'createdAtUtc',
      cell: (l) => <span className={styles.nowrap}>{formatDate(l.createdAtUtc)}</span>,
    },
  ]
  // A column hidden on this device that is no longer in the list (City) must not count as hidden.
  const hidden = list.hidden.filter((h) => columns.some((c) => c.id === h))
  const exportColumns = columns.filter((c) => !hidden.includes(c.id)).flatMap((c) => LEAD_EXPORT_KEYS[c.id] ?? [])

  return (
    <>
      <PageHeader
        title="Leads"
        description="Every enquiry, where it came from and who is following it up."
        actions={canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/leads/new')}>Add lead</Button>}
      />
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, LEAD_FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportLeads(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search leads" placeholder="Showroom, contact, mobile or lead no." value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="open">Open leads</option>
              {options?.statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
              <option value="all">All leads</option>
            </Select>
            <Select aria-label="Source" value={list.filters.sourceId} onChange={(e) => list.setFilters({ sourceId: e.target.value })}>
              <option value="">All sources</option>
              {options?.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            {options?.canAssign && (
              <Select aria-label="Assigned to" value={list.filters.assignedToId} onChange={(e) => list.setFilters({ assignedToId: e.target.value })}>
                <option value="">Everyone</option>
                {options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the leads" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Leads"
                columns={columns}
                hiddenColumns={hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(l) => String(l.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No lead matches" description="Change the search or filters." />
                  ) : (
                    <State
                      title="No open leads"
                      description={canCreate ? 'Add an enquiry as soon as someone calls or visits.' : `Leads are added by ${who(SCREENS.leads, 'create')}.`}
                      action={canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/leads/new')}>Add lead</Button>}
                    />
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

/** On a 1280 px screen this last column would be cut off. It stays in Columns; a choice kept on this device wins. */
const LEAD_HIDDEN = window.innerWidth < 1400 ? ['added'] : []
const LEAD_FILTERS = { status: 'open', sourceId: '', assignedToId: '' }

/** Screen column → the server's export column keys (Application/Crm LeadExport). */
const LEAD_EXPORT_KEYS: Record<string, string[]> = {
  showroom: ['number', 'businessName', 'city'],
  contact: ['contactName', 'mobile'],
  source: ['source'],
  assignedTo: ['assignedTo'],
  followUp: ['nextFollowUpDate'],
  added: ['createdAtUtc'],
  status: ['status'],
}
