import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Copy, Plus, Store, Warehouse } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Toolbar, filtersOn,
  type Column,
} from '../../shared/ui'
import { count } from '../../shared/lib/count'
import { formatDateTime } from '../../shared/lib/format'
import { useListState } from '../../shared/hooks/useListState'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  designNo, exportSiteDesigns, getSiteDesignOptions, getSiteDesigns, SITE_DESIGN_OPTIONS_KEY, SITE_DESIGNS_KEY, STATUS_BADGE, statusName,
  type ShopDesignListItem,
} from './siteDesignsApi'
import styles from './SiteDesigns.module.css'

/** Site designs (task D.2): the working revision of each shop design by default (superseded ones under "All revisions"). */
export function SiteDesignsPage() {
  const canCreate = usePermission(SCREENS.siteDesigns, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.siteDesigns, 'export')
  const navigate = useNavigate()
  const list = useListState('sales.site-designs', { filters: FILTERS, sort: '-updatedAtUtc' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...SITE_DESIGNS_KEY, 'list', params],
    queryFn: ({ signal }) => getSiteDesigns(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: SITE_DESIGN_OPTIONS_KEY, queryFn: ({ signal }) => getSiteDesignOptions(signal) })

  const columns: Column<ShopDesignListItem>[] = [
    {
      id: 'number',
      header: 'Design',
      primary: true,
      hideable: false,
      sortKey: 'number',
      cell: (d) => (
        <span className={styles.person}>
          <Link className={styles.link} to={`/site-designs/${d.id}`}>{d.partyName}</Link>
          <span className={styles.meta}>{designNo(d)}{d.isLead ? ' · lead' : ''}</span>
        </span>
      ),
    },
    { id: 'floorName', header: 'Floor or counter', phone: 'plain', sortKey: 'floorName', value: (d) => d.floorName },
    { id: 'status', header: 'Status', sortKey: 'status', cell: (d) => <Badge variant={STATUS_BADGE[d.status]}>{statusName(options, d.status)}</Badge> },
    WALLS,
    { id: 'updatedAtUtc', header: 'Last saved', sortKey: 'updatedAtUtc', cell: (d) => <span className={styles.nowrap}>{formatDateTime(d.updatedAtUtc)}</span> },
    { id: 'assignedTo', header: 'Salesperson', phone: 'plain', value: (d) => d.assignedTo ?? '' },
  ]
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])
  const add = canCreate && (
    <>
      <Button variant="secondary" icon={<Copy />} onClick={() => void navigate('/site-designs/ready')}>Ready-made counters</Button>
      <Button variant="secondary" icon={<Warehouse />} onClick={() => void navigate('/site-designs/join')}>Put counters in a shop</Button>
      <Button variant="secondary" icon={<Plus />} onClick={() => void navigate('/site-designs/new')}>New shop design</Button>
      <Button variant="primary" icon={<Store />} onClick={() => void navigate('/site-designs/counter/new')}>Design a counter</Button>
    </>
  )

  return (
    <>
      <PageHeader title="Site designs" description="Counters on their own, and whole shops floor by floor." actions={add || <Button icon={<Copy />} onClick={() => void navigate('/site-designs/ready')}>Ready-made counters</Button>} />
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportSiteDesigns(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search site designs" placeholder="Customer, lead, counter, floor or design no." value={list.search} onChange={list.setSearch} />
            <Select aria-label="Counters or shops" value={list.filters.kind} onChange={(e) => list.setFilters({ kind: e.target.value })}>
              <option value="all">All kinds</option>
              <option value="counters">Counters</option>
              <option value="shops">Shops</option>
            </Select>
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="current">Latest only</option>
              {options?.statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
              <option value="all">All revisions</option>
            </Select>
            {options?.canAssign && (
              <Select aria-label="Salesperson" value={list.filters.assignedToId} onChange={(e) => list.setFilters({ assignedToId: e.target.value })}>
                <option value="">Everyone</option>
                {options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the site designs" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Site designs"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(d) => String(d.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No design matches" description="Change the search or filters." />
                  ) : (
                    <State title="No designs yet" description={canCreate ? 'Start one at the shop, from a lead, a customer or here.' : `Designs are made by ${who(SCREENS.siteDesigns, 'create')}.`} action={add} />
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

const FILTERS = { status: 'current', assignedToId: '', kind: 'all' }

/** A counter (task K.2), or a shop with so many walls. */
const WALLS: Column<ShopDesignListItem> = {
  id: 'walls', header: 'Kind', phone: 'plain', cell: (d) => (d.isCounter ? <Badge variant="neutral">Counter</Badge> : <span className={styles.nowrap}>Shop, {count(d.wallCount, 'wall')}</span>),
}

/** Screen column → the server's export column keys (Application/Design ShopDesignExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'revision', 'partyName'],
  floorName: ['isCounter', 'floorName'],
  status: ['status'],
  walls: ['wallCount'],
  updatedAtUtc: ['updatedAtUtc'],
  assignedTo: ['assignedTo'],
}

/**
 * The Shop designs tab on a lead or Customer 360 page: that party's working revisions, and the New shop design and New counter buttons
 * (not for a Won or Lost lead: design for the customer instead).
 */
export function PartySiteDesigns({ customerId, leadId, open = true }: { customerId?: number; leadId?: number; open?: boolean }) {
  const canCreate = usePermission(SCREENS.siteDesigns, 'create') && open
  const who = useWho()
  const navigate = useNavigate()
  const params = {
    ...FILTERS, sort: '-updatedAtUtc', search: '', customerId: customerId ? String(customerId) : '', leadId: leadId ? String(leadId) : '', page: 1, pageSize: 50,
  }
  const { data, isPending, isLoadingError: isError } = useQuery({ queryKey: [...SITE_DESIGNS_KEY, 'list', params], queryFn: ({ signal }) => getSiteDesigns(params, signal) })
  const target = customerId ? `customerId=${customerId}` : `leadId=${leadId}`
  const columns: Column<ShopDesignListItem>[] = [
    { id: 'number', header: 'Design', primary: true, cell: (d) => <Link className={styles.link} to={`/site-designs/${d.id}`}>{designNo(d)}</Link> },
    { id: 'floorName', header: 'Floor or counter', phone: 'plain', value: (d) => d.floorName },
    WALLS,
    { id: 'updatedAtUtc', header: 'Last saved', cell: (d) => <span className={styles.nowrap}>{formatDateTime(d.updatedAtUtc)}</span> },
  ]
  if (isError) return <State kind="error" title="Could not load the shop designs" />
  return (
    <div className={styles.stack}>
      {canCreate && (
        <div className={styles.actions}>
          <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => void navigate(`/site-designs/new?${target}`)}>New shop design</Button>
          <Button variant="secondary" size="sm" icon={<Store />} onClick={() => void navigate(`/site-designs/counter/new?${target}`)}>New counter</Button>
          {data?.items.some((d) => d.isCounter) && <Button variant="secondary" size="sm" icon={<Warehouse />} onClick={() => void navigate(`/site-designs/join?${target}`)}>Put counters in a shop</Button>}
        </div>
      )}
      <DataTable caption="Shop designs" columns={columns} data={data?.items ?? []} getRowId={(d) => String(d.id)} loading={isPending}
        empty={<State title="No shop designs yet" description={!open ? undefined : canCreate ? 'Use New counter or New shop design to start the first one.' : `Designs are made by ${who(SCREENS.siteDesigns, 'create')}.`} />} />
    </div>
  )
}
