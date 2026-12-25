import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, Checkbox, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, State, Toolbar, filtersOn, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { exportSuppliers, getSuppliers, SUPPLIERS_KEY, type SupplierListItem } from './purchaseApi'
import styles from '../../shared/ui/page.module.css'

const FILTERS = { showInactive: false }

/** Screen column → the server's export column keys (Application/Purchase SupplierExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  name: ['name', 'contactPerson'],
  mobile: ['mobile'],
  city: ['city', 'state'],
  terms: ['paymentTermsDays'],
}

/** Suppliers (task 3.2, spec §8): who Mostrar buys from. Standard list kit (server search, sort, paging, columns, Export). */
export function SuppliersPage() {
  const canCreate = usePermission(SCREENS.suppliers, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.suppliers, 'export')
  const navigate = useNavigate()
  const list = useListState('purchase.suppliers', { filters: FILTERS, sort: 'name' })
  const query = { sort: list.sort, search: list.searchFor, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...SUPPLIERS_KEY, 'list', params],
    queryFn: ({ signal }) => getSuppliers(params, signal),
    placeholderData: keepPreviousData,
  })

  const columns: Column<SupplierListItem>[] = [
    {
      id: 'name',
      header: 'Supplier',
      primary: true,
      hideable: false,
      sortKey: 'name',
      cell: (s) => (
        <span className={styles.person}>
          <Link className={styles.link} to={`/suppliers/${s.id}`}>{s.name}</Link>
          <span className={styles.meta}>{s.contactPerson ?? ''}{!s.isActive && ' · Switched off'}</span>
        </span>
      ),
    },
    { id: 'mobile', header: 'Mobile', phone: 'plain', cell: (s) => (s.mobile ? <a className={styles.link} href={`tel:+91${s.mobile}`}>{s.mobile}</a> : '—') },
    { id: 'city', header: 'City', phone: 'plain', sortKey: 'city', cell: (s) => [s.city, s.state].filter(Boolean).join(', ') },
    { id: 'terms', header: 'Payment terms', sortKey: 'paymentTermsDays', align: 'end', cell: (s) => (s.paymentTermsDays == null ? '—' : `${s.paymentTermsDays} days`) },
    { id: 'status', header: 'Status', cell: (s) => <Badge variant={s.isActive ? 'ok' : 'neutral'}>{s.isActive ? 'Active' : 'Switched off'}</Badge> },
  ]
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])
  const add = canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/suppliers/new')}>Add supplier</Button>

  return (
    <>
      <PageHeader title="Suppliers" description="The people you buy board, fabric and other materials from." actions={add} />
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportSuppliers(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search suppliers" placeholder="Name, contact, mobile or city" value={list.search} onChange={list.setSearch} />
            <Checkbox label="Show switched-off" checked={list.filters.showInactive} onChange={(e) => list.setFilters({ showInactive: e.target.checked })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the suppliers" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Suppliers"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(s) => String(s.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No supplier matches" description="Change the search or filters." />
                  ) : (
                    <State title="No suppliers yet" description={canCreate ? 'Add the first supplier you buy from.' : `Suppliers are added by ${who(SCREENS.suppliers, 'create')}.`} action={add} />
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
