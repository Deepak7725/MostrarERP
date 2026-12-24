import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, Checkbox, ColumnChooser, DataTable, ExportButton, PageHeader, Pagination, SearchInput, Select, State, Toolbar, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatINR, formatNumber } from '../../shared/lib/format'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { exportMaterials, getMaterialOptions, getMaterials, MATERIAL_OPTIONS_KEY, MATERIALS_KEY, type MaterialListItem } from './materialsApi'
import styles from '../quotations/Quotations.module.css'

const FILTERS = { categoryId: '', lowStock: false, showInactive: false }

/** Screen column → the server's export column keys (Application/Inventory MaterialExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  name: ['code', 'name'],
  category: ['category'],
  stock: ['stockOnHand', 'unit', 'isLow'],
  minimum: ['minimumStock', 'reorderQuantity'],
  averageCost: ['averageCost'],
  stockValue: ['stockValue'],
}

/**
 * Materials (task 3.1, spec §8): stock on hand per material with a low-stock filter. Standard list kit (server search,
 * sort, paging, columns, Export). Cost columns show only for people with See cost (the API leaves them out otherwise).
 */
export function MaterialsPage() {
  const canCreate = usePermission(SCREENS.materials, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.materials, 'export')
  const navigate = useNavigate()
  const list = useListState('inventory.materials', { filters: FILTERS, sort: 'name' })
  const query = { sort: list.sort, search: list.search, ...list.filters }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...MATERIALS_KEY, 'list', params],
    queryFn: ({ signal }) => getMaterials(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: MATERIAL_OPTIONS_KEY, queryFn: ({ signal }) => getMaterialOptions(signal) })
  const cost = options?.canSeeCost ?? false

  const columns: Column<MaterialListItem>[] = [
    {
      id: 'name',
      header: 'Material',
      primary: true,
      hideable: false,
      sortKey: 'name',
      cell: (m) => (
        <span className={styles.person}>
          <Link className={styles.link} to={`/materials/${m.id}`}>{m.name}</Link>
          <span className={styles.meta}>{m.code}{!m.isActive && ' · Switched off'}</span>
        </span>
      ),
    },
    { id: 'category', header: 'Category', cell: (m) => m.category },
    {
      id: 'stock',
      header: 'Stock on hand',
      sortKey: 'stockOnHand',
      align: 'end',
      cell: (m) => (
        <span className={styles.nowrap}>
          {m.isLow && <Badge variant="warn">Low</Badge>} <span className={styles.num}>{formatNumber(m.stockOnHand)}</span> {m.unit}
        </span>
      ),
    },
    { id: 'minimum', header: 'Minimum', align: 'end', cell: (m) => (m.minimumStock == null ? '—' : <span className={styles.num}>{formatNumber(m.minimumStock)}</span>) },
    ...(cost
      ? [
          { id: 'averageCost', header: 'Average cost', align: 'end' as const, cell: (m: MaterialListItem) => <span className={styles.num}>{formatINR(m.averageCost ?? 0)}</span> },
          { id: 'stockValue', header: 'Stock value', align: 'end' as const, cell: (m: MaterialListItem) => <span className={styles.num}>{formatINR(m.stockValue ?? 0)}</span> },
        ]
      : []),
  ]
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])
  const add = canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/materials/new')}>Add material</Button>

  return (
    <>
      <PageHeader title="Materials" description="Board, fabric, foam and other materials with their stock on hand." actions={add} />
      <Card>
        <CardBody>
          <Toolbar
            actions={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportMaterials(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search materials" placeholder="Name, code or category" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Category" value={list.filters.categoryId} onChange={(e) => list.setFilters({ categoryId: e.target.value })}>
              <option value="">All categories</option>
              {options?.categories.filter((c) => c.isActive || String(c.id) === list.filters.categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Checkbox label="Low stock only" checked={list.filters.lowStock} onChange={(e) => list.setFilters({ lowStock: e.target.checked })} />
            <Checkbox label="Show switched-off" checked={list.filters.showInactive} onChange={(e) => list.setFilters({ showInactive: e.target.checked })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the materials" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Materials"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(m) => String(m.id)}
                loading={isPending}
                empty={
                  list.isFiltered ? (
                    <State title="No material matches" description="Change the search or filters." />
                  ) : (
                    <State title="No materials yet" description={canCreate ? 'Add the first material with its opening stock.' : `Materials are added by ${who(SCREENS.materials, 'create')}.`} action={add} />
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
