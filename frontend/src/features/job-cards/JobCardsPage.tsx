import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import {
  Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Toolbar, filtersOn,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { jobCardColumns } from './jobCardColumns'
import { exportJobCards, getJobCardOptions, getJobCards, JOB_CARD_OPTIONS_KEY, jobCardStatusName, JOB_CARDS_KEY } from './jobCardsApi'

const FILTERS = { status: 'all' }

/** Screen column → the server's export column keys (Application/Production JobCardExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'title', 'customerName', 'orderNumber'],
  status: ['status'],
  targetDate: ['targetDate'],
}

/**
 * Job cards (task 2.3, spec §7). A card is made from an order (Start making or Make in parts on its page), so there is no "New" button here.
 * Standard list kit: search, status filter, columns, export.
 */
export function JobCardsPage() {
  const canExport = usePermission(SCREENS.jobCards, 'export')
  const who = useWho()
  const canCreate = usePermission(SCREENS.jobCards, 'create')
  const canSeeOrders = usePermission(SCREENS.orders)
  const list = useListState('production.jobcards', { filters: FILTERS, sort: '-number' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...JOB_CARDS_KEY, 'list', params],
    queryFn: ({ signal }) => getJobCards(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: JOB_CARD_OPTIONS_KEY, queryFn: ({ signal }) => getJobCardOptions(signal) })
  const columns = jobCardColumns((key) => jobCardStatusName(options, key), true)
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])

  return (
    <>
      <PageHeader title="Job cards" description="Workshop copies with every component, size and finish. Make one from an order." />
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportJobCards(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search job cards" placeholder="Title, job card, order or customer" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="all">All statuses</option>
              {options?.statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </Select>
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the job cards" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Job cards"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(j) => String(j.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No job card matches" description="Change the search or filters." />
                  ) : (
                    <State title="No job cards yet" description={canCreate ? 'Open an order and choose Start making.' : `Job cards are made from an order by ${who(SCREENS.jobCards, 'create')}.`} action={canCreate && canSeeOrders && <Button asChild variant="primary"><Link to="/orders">Open orders</Link></Button>} />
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
