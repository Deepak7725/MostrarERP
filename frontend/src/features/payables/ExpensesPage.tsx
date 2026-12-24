import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import {
  Button, Card, CardBody, ColumnChooser, DataTable, ExportButton, Input, PageHeader, Pagination, SearchInput, Select, State, Toolbar, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatDate, formatINR } from '../../shared/lib/format'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { EXPENSE_OPTIONS_KEY, EXPENSES_KEY, exportExpenses, getExpenseOptions, getExpenses, type ExpenseListItem } from './payablesApi'
import styles from '../quotations/Quotations.module.css'

const FILTERS = { headId: '', from: '', to: '' }

/** Screen column → the server's export column keys (Application/Purchase ExpenseExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  expenseDate: ['expenseDate', 'head'],
  amount: ['amount'],
  gstAmount: ['gstAmount'],
  mode: ['mode'],
  paidTo: ['paidTo'],
  note: ['note'],
}

const columns: Column<ExpenseListItem>[] = [
  {
    id: 'expenseDate',
    header: 'Expense',
    primary: true,
    hideable: false,
    sortKey: 'expenseDate',
    cell: (x) => (
      <span className={styles.person}>
        <Link className={styles.link} to={`/expenses/${x.id}`}>{x.head}</Link>
        <span className={styles.meta}>{formatDate(x.expenseDate)}</span>
      </span>
    ),
  },
  { id: 'amount', header: 'Amount', sortKey: 'amount', align: 'end', cell: (x) => formatINR(x.amount) },
  { id: 'gstAmount', header: 'GST included', align: 'end', cell: (x) => (x.gstAmount == null ? '—' : formatINR(x.gstAmount)) },
  { id: 'mode', header: 'Mode', cell: (x) => x.mode ?? '—' },
  { id: 'paidTo', header: 'Paid to', cell: (x) => x.paidTo ?? '—' },
  { id: 'note', header: 'Note', cell: (x) => x.note ?? '—' },
]

/** Expenses (task 4.3, spec §10). */
export function ExpensesPage() {
  const navigate = useNavigate()
  const canCreate = usePermission(SCREENS.expenses, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.expenses, 'export')
  const list = useListState('billing.expenses', { filters: FILTERS, sort: '-expenseDate' })
  const { data: options } = useQuery({ queryKey: EXPENSE_OPTIONS_KEY, queryFn: ({ signal }) => getExpenseOptions(signal) })
  const query = { sort: list.sort, search: list.search, ...list.filters }
  const request = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...EXPENSES_KEY, 'list', request],
    queryFn: ({ signal }) => getExpenses(request, signal),
    placeholderData: keepPreviousData,
  })
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])

  const add = canCreate && <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/expenses/new')}>Add expense</Button>
  return (
    <>
      <PageHeader
        title="Expenses"
        description="Day-to-day business expenses, by head."
        actions={add}
      />
      <Card>
        <CardBody>
          <Toolbar
            actions={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportExpenses(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search expenses" placeholder="Head, paid to or note" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Head" value={list.filters.headId} onChange={(e) => list.setFilters({ headId: e.target.value })}>
              <option value="">All heads</option>
              {options?.heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </Select>
            <Input type="date" aria-label="From date" value={list.filters.from} onChange={(e) => list.setFilters({ from: e.target.value })} />
            <Input type="date" aria-label="To date" value={list.filters.to} onChange={(e) => list.setFilters({ to: e.target.value })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the expenses" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Expenses"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(x) => String(x.id)}
                loading={isPending}
                empty={
                  list.isFiltered
                    ? <State title="No expense matches" description="Change the search or filters." />
                    : <State title="No expenses yet" description={canCreate ? 'Add the first expense, with a photo of its bill.' : `Expenses are added by ${who(SCREENS.expenses, 'create')}.`} action={add} />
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
