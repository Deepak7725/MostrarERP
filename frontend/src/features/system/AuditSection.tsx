import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { History } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, CardHeader, DataTable, Dialog, Input, Pagination, SearchInput, Select, Skeleton, State, Toolbar,
  type BadgeVariant, type Column,
} from '../../shared/ui'
import { formatDateTime } from '../../shared/lib/format'
import { AUDIT_KEY, EMPTY_AUDIT_FILTERS, getAudit, getAuditEntry, getAuditOptions, type AuditAction, type AuditFilters, type AuditRow } from './systemApi'
import styles from './System.module.css'

/** Action words and badge colours (design §5.4: a status is always a word). */
const ACTIONS: Record<AuditAction, { label: string; variant: BadgeVariant }> = {
  Created: { label: 'Added', variant: 'ok' },
  Updated: { label: 'Edited', variant: 'accent' },
  Deleted: { label: 'Deleted', variant: 'bad' },
}

const SORTS = [
  { value: '-occurredAt', label: 'Newest first' },
  { value: 'occurredAt', label: 'Oldest first' },
  { value: 'recordType', label: 'Record type' },
  { value: 'action', label: 'Action' },
]

/**
 * System → Audit log (task 0.12, spec §1): every add, edit and delete with who, when and the old and new values.
 * Filtered, sorted and paged on the server. A row opens a dialog with Field / Old value / New value
 * (decided 19 Nov 2026). Read only.
 */
export function AuditSection() {
  const [filters, setFilters] = useState<AuditFilters>(EMPTY_AUDIT_FILTERS)
  const [sort, setSort] = useState('-occurredAt')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [openId, setOpenId] = useState<number | null>(null)

  const options = useQuery({ queryKey: [...AUDIT_KEY, 'options'], queryFn: ({ signal }) => getAuditOptions(signal), staleTime: 60_000 })
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: [...AUDIT_KEY, { page, pageSize, sort, filters }],
    queryFn: ({ signal }) => getAudit({ page, pageSize, sort, filters }, signal),
    placeholderData: keepPreviousData,
  })

  const set = (patch: Partial<AuditFilters>) => {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(1)
  }
  const companies = options.data?.companies ?? []
  const manyCompanies = companies.length > 1
  const users = (options.data?.users ?? []).filter((u) => !filters.companyId || u.isSuperAdmin || String(u.companyId) === filters.companyId)
  const recordTypes = (options.data?.recordTypes ?? []).filter((t) => !filters.module || t.module === filters.module)
  const filtered = Object.entries(filters).some(([, v]) => v !== '')

  const columns: Column<AuditRow>[] = [
    {
      id: 'when',
      header: 'When',
      primary: true,
      cell: (r) => (
        <button type="button" className={styles.linkButton} onClick={() => setOpenId(r.id)}>
          {formatDateTime(r.occurredAtUtc)}
        </button>
      ),
    },
    { id: 'who', header: 'Who', value: (r) => r.userName },
    ...(manyCompanies ? [{ id: 'company', header: 'Company', value: (r: AuditRow) => r.companyName ?? '—' }] : []),
    { id: 'module', header: 'Module', value: (r) => r.module },
    { id: 'record', header: 'Record', value: (r) => `${r.recordTypeName} #${r.recordId}` },
    { id: 'action', header: 'Action', cell: (r) => <Badge variant={ACTIONS[r.action].variant}>{ACTIONS[r.action].label}</Badge> },
    { id: 'fields', header: 'Changed', cell: (r) => <span className={styles.fields}>{r.fields.length ? r.fields.join(', ') : '—'}</span> },
  ]

  return (
    <Card>
      <CardHeader title="Audit log" description="Every add, edit and delete, with who did it and the old and new values. Kept forever." />
      <CardBody>
        <Toolbar actions={filtered && <Button variant="ghost" size="sm" onClick={() => set(EMPTY_AUDIT_FILTERS)}>Clear filters</Button>}>
          <SearchInput label="Search values" placeholder="Search old and new values" value={filters.search} onChange={(v) => set({ search: v })} />
          {manyCompanies && (
            <Select aria-label="Company" value={filters.companyId} onChange={(e) => set({ companyId: e.target.value, userId: '' })}>
              <option value="">All companies</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
          <Select aria-label="Person" value={filters.userId} onChange={(e) => set({ userId: e.target.value })}>
            <option value="">Everyone</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.isSuperAdmin ? `${u.name} (support)` : u.name}</option>)}
          </Select>
          <Select aria-label="Module" value={filters.module} onChange={(e) => set({ module: e.target.value, recordType: '' })}>
            <option value="">All modules</option>
            {options.data?.modules.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
          <Select aria-label="Record type" value={filters.recordType} onChange={(e) => set({ recordType: e.target.value })}>
            <option value="">All records</option>
            {recordTypes.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
          </Select>
          <Select aria-label="Action" value={filters.action} onChange={(e) => set({ action: e.target.value })}>
            <option value="">All actions</option>
            {(Object.keys(ACTIONS) as AuditAction[]).map((a) => <option key={a} value={a}>{ACTIONS[a].label}</option>)}
          </Select>
          <label className={styles.filter}>
            <span className={styles.filterLabel}>Record no.</span>
            <Input inputMode="numeric" value={filters.recordId} onChange={(e) => set({ recordId: e.target.value })} />
          </label>
          <label className={styles.filter}>
            <span className={styles.filterLabel}>From</span>
            <Input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className={styles.filter}>
            <span className={styles.filterLabel}>To</span>
            <Input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} />
          </label>
          <Select aria-label="Sort" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1) }}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </Toolbar>
        {isError ? (
          <State kind="error" title="Could not load the audit log" description={error.message} action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <>
            <DataTable
              caption="Audit log"
              columns={columns}
              data={data?.items ?? []}
              getRowId={(r) => String(r.id)}
              loading={isPending}
              empty={<State icon={<History />} title={filtered ? 'Nothing matches these filters' : 'No changes recorded yet'} />}
            />
            {data && data.total > 0 && (
              <Pagination
                page={page}
                pageSize={pageSize}
                total={data.total}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size)
                  setPage(1)
                }}
              />
            )}
          </>
        )}
      </CardBody>
      {openId !== null && (
        <AuditDialog
          id={openId}
          onClose={() => setOpenId(null)}
          onRecordHistory={(row) => {
            set({ ...EMPTY_AUDIT_FILTERS, companyId: manyCompanies && row.companyId ? String(row.companyId) : '', recordType: row.recordType, recordId: row.recordId })
            setOpenId(null)
          }}
        />
      )}
    </Card>
  )
}

function AuditDialog({ id, onClose, onRecordHistory }: { id: number; onClose: () => void; onRecordHistory: (row: AuditRow) => void }) {
  const { data, isPending, isError, error } = useQuery({ queryKey: [...AUDIT_KEY, 'entry', id], queryFn: ({ signal }) => getAuditEntry(id, signal) })
  const row = data?.row

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title={row ? `${row.recordTypeName} #${row.recordId} – ${ACTIONS[row.action].label}` : 'Change'}
      description={row ? `${formatDateTime(row.occurredAtUtc)} by ${row.userName}${row.companyName ? ` · ${row.companyName}` : ''} · ${row.module}` : undefined}
      footer={
        <>
          {row && <Button variant="secondary" onClick={() => onRecordHistory(row)}>All changes to this record</Button>}
          <Button variant="primary" onClick={onClose}>Close</Button>
        </>
      }
    >
      {isPending ? (
        <Skeleton height="8rem" />
      ) : isError ? (
        <State kind="error" title="Could not load this change" description={error.message} />
      ) : data.changes.length === 0 ? (
        <p className={styles.muted}>No field values were recorded for this change.</p>
      ) : (
        <div className={styles.changesWrap}>
          <table className={styles.changes}>
            <caption className="sr-only">Changed fields</caption>
            <thead>
              <tr>
                <th scope="col">Field</th>
                {data.row.action !== 'Created' && <th scope="col">Old value</th>}
                <th scope="col">{data.row.action === 'Created' ? 'Value' : 'New value'}</th>
              </tr>
            </thead>
            <tbody>
              {data.changes.map((c) => (
                <tr key={c.field}>
                  <th scope="row">{c.label}</th>
                  {data.row.action !== 'Created' && <td className={c.old === null ? styles.empty : styles.old}>{c.old ?? '—'}</td>}
                  <td className={c.new === null ? styles.empty : undefined}>{c.new ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  )
}
