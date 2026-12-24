import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { IndianRupee } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, ColumnChooser, DataTable, Dialog, ExportButton, Field, Input, PageHeader, Pagination, SearchInput, Select, State, Toolbar, type Column,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { formatDate, formatINR } from '../../shared/lib/format'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import {
  BILL_OPTIONS_KEY, exportSupplierPayments, getBillOptions, getSupplierPayments, PAYMENT_STATUS_BADGE, SUPPLIER_PAYMENTS_KEY, type SupplierPaymentListItem,
} from './payablesApi'
import { PaySupplierDialog } from './PayablesDialogs'
import styles from '../quotations/Quotations.module.css'

const FILTERS = { status: '', supplierId: '', from: '', to: '' }

/** Screen column → the server's export column keys (Application/Purchase SupplierPaymentExport). */
const EXPORT_KEYS: Record<string, string[]> = {
  number: ['number', 'supplier'],
  status: ['status'],
  paymentDate: ['paymentDate'],
  mode: ['mode'],
  reference: ['reference'],
  amount: ['amount'],
}

const columns: Column<SupplierPaymentListItem>[] = [
  {
    id: 'number',
    header: 'Payment',
    primary: true,
    hideable: false,
    sortKey: 'number',
    cell: (p) => (
      <span className={styles.person}>
        <Link className={styles.link} to={`/supplier-payments/${p.id}`}>{p.number}</Link>
        <span className={styles.meta}>{p.supplier}</span>
      </span>
    ),
  },
  { id: 'status', header: 'Status', sortKey: 'status', cell: (p) => <Badge variant={PAYMENT_STATUS_BADGE[p.status]}>{p.status}</Badge> },
  { id: 'paymentDate', header: 'Date', sortKey: 'paymentDate', cell: (p) => <span className={styles.nowrap}>{formatDate(p.paymentDate)}</span> },
  { id: 'mode', header: 'Mode', cell: (p) => p.mode },
  { id: 'reference', header: 'Reference', cell: (p) => p.reference ?? '—' },
  { id: 'amount', header: 'Amount', sortKey: 'amount', align: 'end', cell: (p) => formatINR(p.amount) },
]

/** Supplier payments (task 4.3, spec §10). "Pay supplier" asks which supplier, then opens the split box. */
export function SupplierPaymentsPage() {
  const canCreate = usePermission(SCREENS.supplierPayments, 'create')
  const who = useWho()
  const canExport = usePermission(SCREENS.supplierPayments, 'export')
  const [choosing, setChoosing] = useState(false)
  const [paying, setPaying] = useState<number | null>(null)
  const list = useListState('billing.supplierPayments', { filters: FILTERS, sort: '-number' })
  const { data: options } = useQuery({ queryKey: BILL_OPTIONS_KEY, queryFn: ({ signal }) => getBillOptions(signal) })
  const query = { sort: list.sort, search: list.search, ...list.filters }
  const request = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...SUPPLIER_PAYMENTS_KEY, 'list', request],
    queryFn: ({ signal }) => getSupplierPayments(request, signal),
    placeholderData: keepPreviousData,
  })
  const exportColumns = columns.filter((c) => !list.hidden.includes(c.id)).flatMap((c) => EXPORT_KEYS[c.id] ?? [])

  const add = canCreate && <Button variant="primary" icon={<IndianRupee />} onClick={() => setChoosing(true)}>Pay supplier</Button>
  return (
    <>
      <PageHeader
        title="Supplier payments"
        description="Money paid to suppliers, set against their bills."
        actions={add}
      />
      <Card>
        <CardBody>
          <Toolbar
            actions={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                <ColumnChooser columns={columns} hidden={list.hidden} onChange={list.setHidden} />
                {canExport && <ExportButton onExport={() => exportSupplierPayments(query, exportColumns)} />}
              </>
            }
          >
            <SearchInput label="Search payments" placeholder="Payment no., reference or supplier" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilters({ status: e.target.value })}>
              <option value="">All statuses</option>
              <option value="Paid">Paid</option>
              <option value="Cancelled">Cancelled</option>
            </Select>
            <Select aria-label="Supplier" value={list.filters.supplierId} onChange={(e) => list.setFilters({ supplierId: e.target.value })}>
              <option value="">All suppliers</option>
              {options?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Input type="date" aria-label="From date" value={list.filters.from} onChange={(e) => list.setFilters({ from: e.target.value })} />
            <Input type="date" aria-label="To date" value={list.filters.to} onChange={(e) => list.setFilters({ to: e.target.value })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the payments" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : (
            <>
              <DataTable
                caption="Supplier payments"
                columns={columns}
                hiddenColumns={list.hidden}
                sort={list.sort}
                onSortChange={list.setSort}
                data={data?.items ?? []}
                getRowId={(p) => String(p.id)}
                loading={isPending}
                empty={
                  list.isFiltered
                    ? <State title="No payment matches" description="Change the search or filters." />
                    : <State title="No payments yet" description={canCreate ? 'Choose the supplier, then the bills you paid.' : `Payments are recorded by ${who(SCREENS.supplierPayments, 'create')}.`} action={add} />
                }
              />
              {data && data.total > 0 && (
                <Pagination page={list.page} pageSize={list.pageSize} total={data.total} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} />
              )}
            </>
          )}
        </CardBody>
      </Card>
      {choosing && <ChooseSupplier suppliers={options?.suppliers ?? []} onClose={() => setChoosing(false)} onChoose={(id) => { setChoosing(false); setPaying(id) }} />}
      {paying !== null && <PaySupplierDialog supplierId={paying} onClose={() => setPaying(null)} />}
    </>
  )
}

function ChooseSupplier({ suppliers, onClose, onChoose }: { suppliers: { id: number; name: string }[]; onClose: () => void; onChoose: (id: number) => void }) {
  const [id, setId] = useState('')
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title="Pay which supplier?" onSubmit={() => id && onChoose(Number(id))}
      footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button type="submit" variant="primary" disabled={!id}>Next</Button></>}>
      <Field label="Supplier" required>
        <Select value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Choose…</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </Field>
    </Dialog>
  )
}
