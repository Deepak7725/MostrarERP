import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Bug } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, DataTable, Dialog, Input, Pagination, SearchInput, Skeleton, State, Toolbar, type Column } from '../../shared/ui'
import { formatDateTime } from '../../shared/lib/format'
import { ERRORS_KEY, getError, getErrors, type ErrorRow } from './systemApi'
import styles from './System.module.css'

/**
 * System → Errors (task 0.12, spec §1): unexpected server errors with time, user and request. Kept 30 days, like the
 * log files (decided 19 Nov 2026). A row opens the technical details and the trace id the user saw.
 */
export function ErrorsSection() {
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [openId, setOpenId] = useState<number | null>(null)
  const { data, isPending, isLoadingError: isError, error, refetch } = useQuery({
    queryKey: [...ERRORS_KEY, { page, pageSize, search, from, to }],
    queryFn: ({ signal }) => getErrors({ page, pageSize, search, from, to }, signal),
    placeholderData: keepPreviousData,
  })
  const first = (setter: (v: string) => void) => (v: string) => {
    setter(v)
    setPage(1)
  }
  const filtered = !!(search || from || to)

  const columns: Column<ErrorRow>[] = [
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
    { id: 'who', header: 'Who', value: (r) => r.userName ?? 'Not signed in' },
    { id: 'company', header: 'Company', value: (r) => r.companyName ?? '—' },
    { id: 'request', header: 'Request', cell: (r) => <span className={styles.path}>{`${r.method} ${r.path}`}</span> },
    { id: 'message', header: 'Error', cell: (r) => <span className={styles.fields}>{r.message}</span> },
  ]

  return (
    <Card>
      <CardHeader title="Errors" description="Unexpected server errors from the last 30 days. Staff see only a short message and a trace id." />
      <CardBody>
        <Toolbar
          actions={filtered && (
            <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setFrom(''); setTo(''); setPage(1) }}>
              Clear filters
            </Button>
          )}
        >
          <SearchInput label="Search errors" placeholder="Message, address or trace id" value={search} onChange={first(setSearch)} />
          <label className={styles.filter}>
            <span className={styles.filterLabel}>From</span>
            <Input type="date" value={from} max={to || undefined} onChange={(e) => first(setFrom)(e.target.value)} />
          </label>
          <label className={styles.filter}>
            <span className={styles.filterLabel}>To</span>
            <Input type="date" value={to} min={from || undefined} onChange={(e) => first(setTo)(e.target.value)} />
          </label>
        </Toolbar>
        {isError ? (
          <State kind="error" title="Could not load the errors" description={error.message} action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <>
            <DataTable
              caption="Errors"
              columns={columns}
              data={data?.items ?? []}
              getRowId={(r) => String(r.id)}
              loading={isPending}
              empty={<State icon={<Bug />} title={filtered ? 'No error matches' : 'No errors in the last 30 days'} />}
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
      {openId !== null && <ErrorDialog id={openId} onClose={() => setOpenId(null)} />}
    </Card>
  )
}

function ErrorDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { data, isPending, isLoadingError: isError, error } = useQuery({ queryKey: [...ERRORS_KEY, 'entry', id], queryFn: ({ signal }) => getError(id, signal) })
  const row = data?.row

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Server error"
      description={row ? formatDateTime(row.occurredAtUtc) : undefined}
      footer={<Button variant="primary" onClick={onClose}>Close</Button>}
    >
      {isPending ? (
        <Skeleton height="10rem" />
      ) : isError ? (
        <State kind="error" title="Could not load this error" description={error.message} />
      ) : (
        <div className={styles.stack}>
          <dl className={styles.facts}>
            <dt>Who</dt>
            <dd>{data.row.userName ?? 'Not signed in'}{data.row.companyName ? ` · ${data.row.companyName}` : ''}</dd>
            <dt>Request</dt>
            <dd className="mono">{data.row.method} {data.row.path}</dd>
            <dt>Answer</dt>
            <dd>{data.row.statusCode}</dd>
            <dt>Error</dt>
            <dd>{data.row.message}</dd>
            <dt>Type</dt>
            <dd className="mono">{data.row.errorType}</dd>
            <dt>Trace id</dt>
            <dd className="mono">{data.row.traceId}</dd>
          </dl>
          <pre className={styles.details} aria-label="Technical details" tabIndex={0}>{data.details}</pre>
        </div>
      )}
    </Dialog>
  )
}
