import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, Checkbox, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Toolbar, filtersOn,
  type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { CUSTOMER_OPTIONS_KEY, CUSTOMERS_KEY, exportCustomers, getCustomerOptions, getCustomers, type CustomerListItem } from './customersApi'
import styles from './Leads.module.css'

/**
 * Customers (task 1.4, spec §3). Standard list kit: server search, sort and paging, Columns, Export, last filters remembered
 * on this device. Switched-off customers are hidden unless asked for.
 */
export function CustomersPage() {
  const canCreate = usePermission(SCREENS.customers, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.customers, 'export')
  const navigate = useNavigate()
  const list = useListState('crm.customers', { filters: CUSTOMER_FILTERS, sort: 'businessName' })
  const query = { sort: list.sort, search: list.searchFor, assignedToId: list.filters.assignedToId, showInactive: list.filters.showInactive }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...CUSTOMERS_KEY, 'list', params],
    queryFn: ({ signal }) => getCustomers(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: CUSTOMER_OPTIONS_KEY, queryFn: ({ signal }) => getCustomerOptions(signal) })

  const columns: Column<CustomerListItem>[] = [
    {
      id: 'business',
      header: 'Business',
      primary: true,
      hideable: false,
      sortKey: 'businessName',
      cell: (c) => (
        <span className={styles.person}>
          <Link className={styles.link} to={`/customers/${c.id}`}>{c.businessName}</Link>
          <span className={styles.meta}>{c.code}</span>
        </span>
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      phone: 'plain',
      cell: (c) =>
        c.contactName ? (
          <span className={styles.person}>
            {c.contactName}
            <span className={styles.meta}>{c.contactMobile}</span>
          </span>
        ) : (
          ''
        ),
    },
    { id: 'city', header: 'City', phone: 'plain', sortKey: 'city', value: (c) => c.city },
    { id: 'gstin', header: 'GSTIN', phone: 'hidden', sortKey: 'gstin', value: (c) => c.gstin ?? '' },
    { id: 'assignedTo', header: 'Salesperson', phone: 'plain', value: (c) => c.assignedTo ?? '' },
    {
      id: 'status',
      header: 'Status',
      sortKey: 'isActive',
      cell: (c) => <Badge variant={c.isActive ? 'ok' : 'neutral'}>{c.isActive ? 'Active' : 'Switched off'}</Badge>,
    },
  ]
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => CUSTOMER_EXPORT_KEYS[c.id] ?? [])

  return (
    <>
      <PageHeader
        title="Customers"
        description="Jewellers and brands, their contacts and showrooms."
        actions={canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/customers/new')}>Add customer</Button>}
      />
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, CUSTOMER_FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportCustomers(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search customers" placeholder="Name, code, GSTIN, city or contact" value={list.search} onChange={list.setSearch} />
            {options?.canAssign && (
              <Select aria-label="Salesperson" value={list.filters.assignedToId} onChange={(e) => list.setFilters({ assignedToId: e.target.value })}>
                <option value="">Everyone</option>
                {options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
            <Checkbox label="Show switched-off" checked={list.filters.showInactive} onChange={(e) => list.setFilters({ showInactive: e.target.checked })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the customers" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Customers"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(c) => String(c.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No customer matches" description="Change the search or filters." />
                  ) : (
                    <State
                      title="No customers yet"
                      description={canCreate ? 'Customers come from a lead who buys, or add one here.' : `Customers are added by ${who(SCREENS.customers, 'create')}.`}
                      action={canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/customers/new')}>Add customer</Button>}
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

const CUSTOMER_FILTERS = { assignedToId: '', showInactive: false }

/** Screen column → the server's export column keys (Application/Crm CustomerExport). */
const CUSTOMER_EXPORT_KEYS: Record<string, string[]> = {
  business: ['code', 'businessName'],
  contact: ['contactName', 'contactMobile'],
  city: ['city'],
  gstin: ['gstin'],
  assignedTo: ['assignedTo'],
  status: ['isActive'],
}
