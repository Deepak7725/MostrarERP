import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import {
  Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Tabs, TabsContent, TabsList,
  TabsTrigger, Toolbar, filtersOn,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  CHALLANS_KEY, exportChallans, exportInstallations, getChallans, getChallanStatuses, getInstallations, getInstallationStatuses, INSTALLATIONS_KEY,
} from './dispatchApi'
import { challanColumns, installationColumns } from './dispatchColumns'

/** Screen column → the server's export column keys (Application/Dispatch ChallanExport, InstallationExport). */
const CHALLAN_FILTERS = { status: '' }
const INSTALLATION_FILTERS = { status: 'Planned' }
const CHALLAN_EXPORT: Record<string, string[]> = {
  number: ['number', 'customerName'], status: ['status'], order: ['orderNumber'], challanDate: ['challanDate'], boxes: ['boxes'], transport: ['transporter', 'vehicleNumber'],
}
const INSTALLATION_EXPORT: Record<string, string[]> = {
  plannedDate: ['plannedDate'], order: ['orderNumber', 'customerName'], site: ['site'], status: ['status'], doneOn: ['doneOn', 'doneBy'],
}

/**
 * Dispatch (task 5.1, spec §9): delivery challans and installation visits, one tab each (?tab=installations opens the second).
 * Challans are made from an order (its Dispatch tab), so there is no "New" button here.
 */
export function DispatchPage() {
  const [search, setSearch] = useSearchParams()
  const tab = search.get('tab') === 'installations' ? 'installations' : 'challans'
  return (
    <>
      <PageHeader title="Dispatch" description="Delivery challans and installation visits. Make a challan from an order’s Dispatch tab." />
      <Card>
        <CardBody>
          <Tabs value={tab} onValueChange={(v) => setSearch(v === 'installations' ? { tab: v } : {}, { replace: true })}>
            <TabsList aria-label="Dispatch">
              <TabsTrigger value="challans">Challans</TabsTrigger>
              <TabsTrigger value="installations">Installations</TabsTrigger>
            </TabsList>
            <TabsContent value="challans">
              <ChallanList />
            </TabsContent>
            <TabsContent value="installations">
              <InstallationList />
            </TabsContent>
          </Tabs>
        </CardBody>
      </Card>
    </>
  )
}

function ChallanList() {
  const canExport = usePermission(SCREENS.dispatch, 'export')
  const canCreate = usePermission(SCREENS.dispatch, 'create')
  const canSeeOrders = usePermission(SCREENS.orders)
  const who = useWho()
  const list = useListState('dispatch.challans', { filters: CHALLAN_FILTERS, sort: '-number' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...CHALLANS_KEY, 'list', params],
    queryFn: ({ signal }) => getChallans(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: statuses } = useQuery({ queryKey: [...CHALLANS_KEY, 'statuses'], queryFn: ({ signal }) => getChallanStatuses(signal) })
  const columns = challanColumns(statuses)
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => CHALLAN_EXPORT[c.id] ?? [])
  return (
    <>
      <Toolbar
        filtersOn={filtersOn(list.filters, CHALLAN_FILTERS)}
        tools={
          <>
            {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
            <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
            {canExport && <ExportButton onExport={() => exportChallans(query, exportColumns)} />}
          </>
        }
      >
        <SearchInput label="Search challans" placeholder="Challan no., customer, order or vehicle" value={list.search} onChange={list.setSearch} />
        <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
          <option value="">All statuses</option>
          {statuses?.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
        </Select>
      </Toolbar>
      {isError ? (
        <State kind="error" title="Could not load the challans" action={<Button onClick={() => void refetch()}>Try again</Button>} />
      ) : (
        <>
          <DataTable
            caption="Delivery challans"
            columns={columns}
            hiddenColumns={list.hidden}
            sort={list.sort}
            onSortChange={list.setSort}
            data={data?.items ?? []}
            getRowId={(c) => String(c.id)}
            loading={isPending}
            empty={list.isFiltered
              ? <State title="No challan matches" description="Change the search or filters." />
              : <State title="No challans yet" description={canCreate ? 'Open an order that is Ready and choose New challan.' : `Challans are made from an order by ${who(SCREENS.dispatch, 'create')}.`} action={canCreate && canSeeOrders && <Button asChild variant="primary"><Link to="/orders">Open orders</Link></Button>} />}
          />
          {data && data.total > 0 && (
            <Pagination page={list.page} pageSize={list.pageSize} total={data.total} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} />
          )}
        </>
      )}
    </>
  )
}

function InstallationList() {
  const canExport = usePermission(SCREENS.dispatch, 'export')
  const canCreate = usePermission(SCREENS.dispatch, 'create')
  const canSeeOrders = usePermission(SCREENS.orders)
  const who = useWho()
  const list = useListState('dispatch.installations', { filters: INSTALLATION_FILTERS, sort: 'plannedDate' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...INSTALLATIONS_KEY, 'list', params],
    queryFn: ({ signal }) => getInstallations(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: statuses } = useQuery({ queryKey: [...INSTALLATIONS_KEY, 'statuses'], queryFn: ({ signal }) => getInstallationStatuses(signal) })
  const columns = installationColumns(statuses)
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => INSTALLATION_EXPORT[c.id] ?? [])
  return (
    <>
      <Toolbar
        filtersOn={filtersOn(list.filters, INSTALLATION_FILTERS)}
        tools={
          <>
            {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
            <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
            {canExport && <ExportButton onExport={() => exportInstallations(query, exportColumns)} />}
          </>
        }
      >
        <SearchInput label="Search installations" placeholder="Customer, order or fitter" value={list.search} onChange={list.setSearch} />
        <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
          <option value="all">All statuses</option>
          {statuses?.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
        </Select>
      </Toolbar>
      {isError ? (
        <State kind="error" title="Could not load the installations" action={<Button onClick={() => void refetch()}>Try again</Button>} />
      ) : (
        <>
          <DataTable
            caption="Installations"
            columns={columns}
            hiddenColumns={list.hidden}
            sort={list.sort}
            onSortChange={list.setSort}
            data={data?.items ?? []}
            getRowId={(i) => String(i.id)}
            loading={isPending}
            empty={list.isFiltered
              ? <State title="No installation matches" description="Change the search or filters." />
              : <State title="No installations planned" description={canCreate ? 'Open a dispatched order and choose Plan installation.' : `Installations are planned from an order by ${who(SCREENS.dispatch, 'create')}.`} action={canCreate && canSeeOrders && <Button asChild variant="primary"><Link to="/orders">Open orders</Link></Button>} />}
          />
          {data && data.total > 0 && (
            <Pagination page={list.page} pageSize={list.pageSize} total={data.total} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} />
          )}
        </>
      )}
    </>
  )
}
