import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'
import { Printer } from 'lucide-react'
import { Button, Card, CardBody, DataTable, DateRange, ExportButton, Field, PageHeader, Select, State, Toolbar, type Column } from '../../shared/ui'
import { getMaterials } from '../materials/materialsApi'
import { datesText, todayIst } from '../../shared/lib/dateRange'
import { monthStart } from '../invoices/tally'
import { SCREENS, usePermission } from '../auth/permissions'
import { formatCell } from './reportFormat'
import styles from '../../shared/ui/page.module.css'
import { exportReport, getReport, getReports, REPORTS_KEY, type ReportInfo, type ReportValue } from './reportsApi'

/** The most rows drawn on screen; the Excel file has them all. */
const SCREEN_ROWS = 500

interface Row {
  id: string
  cells: ReportValue[]
  total: boolean
}

/**
 * Reports (task 5.2, spec §11): pick a report, set the dates, read it, download it as Excel or print it (save as PDF
 * from the browser's print box). Only reports the person may open are listed, in their own data scope.
 */
export function ReportsPage() {
  const canExport = usePermission(SCREENS.reports, 'export')
  const canPrint = usePermission(SCREENS.reports, 'print')
  const [params, setParams] = useSearchParams()
  const today = todayIst()
  const [from, setFrom] = useState(monthStart(today))
  const [to, setTo] = useState(today)
  const [materialId, setMaterialId] = useState('')

  const list = useQuery({ queryKey: REPORTS_KEY, queryFn: ({ signal }) => getReports(signal) })
  const reports = list.data ?? []
  const info = reports.find((r) => r.key === params.get('r')) ?? null
  const areas = [...new Set(reports.map((r) => r.area))].map((area) => ({ area, items: reports.filter((r) => r.area === area) }))

  const query = { from, to, materialId }
  const result = useQuery({
    queryKey: [...REPORTS_KEY, info?.key, info?.usesDates ? from : '', info?.usesDates ? to : '', info?.usesMaterial ? materialId : ''],
    queryFn: ({ signal }) => getReport(info as ReportInfo, query, signal),
    enabled: info !== null,
  })
  const materials = useQuery({
    queryKey: ['materials', 'for-reports'],
    queryFn: ({ signal }) => getMaterials({ sort: 'name', search: '', categoryId: '', lowStock: false, showInactive: false, page: 1, pageSize: 200 }, signal),
    enabled: info?.usesMaterial === true,
  })

  const data = result.data
  const columns: Column<Row>[] = (data?.columns ?? []).map((c, i) => ({
    id: c.key,
    header: c.header,
    primary: i === 0,
    hideable: false,
    align: c.format === 'money' || c.format === 'number' || c.format === 'percent' ? 'end' : 'start',
    // The Total row's first cell is the word "Total", whatever the column's format.
    cell: (r) => {
      const text = r.total && i === 0 ? String(r.cells[0] ?? 'Total') : formatCell(r.cells[i], c.format)
      if (r.total && (i === 0 || r.cells[i] != null)) return <strong>{text}</strong>
      return c.format === 'text' || text === '—' ? text : <span className={styles.nowrap}>{text}</span>
    },
  }))
  const shown = data ? data.rows.slice(0, SCREEN_ROWS) : []
  const rows: Row[] = [
    ...shown.map((cells, i) => ({ id: String(i), cells, total: false })),
    ...(data?.totals ? [{ id: 'total', cells: data.totals, total: true }] : []),
  ]
  const none = reports.length === 0 && !list.isPending

  return (
    <>
      <PageHeader title="Reports" description="Pick a report, choose the dates, then read it, download it as Excel or print it." />
      {list.isLoadingError ? (
        <State kind="error" title="Could not load the reports" action={<Button onClick={() => void list.refetch()}>Try again</Button>} />
      ) : (
        <Card>
          <CardBody>
            <Toolbar
              actions={
                <>
                  {canPrint && info && <Button size="sm" variant="secondary" icon={<Printer />} onClick={() => window.print()}>Print</Button>}
                  {canExport && info && <ExportButton onExport={() => exportReport(info, query)} />}
                </>
              }
            >
              <Field label="Report">
                <Select value={info?.key ?? ''} onChange={(e) => setParams(e.target.value ? { r: e.target.value } : {})} disabled={list.isPending}>
                  <option value="">Choose a report…</option>
                  {areas.map((g) => (
                    <optgroup key={g.area} label={g.area}>
                      {g.items.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
                    </optgroup>
                  ))}
                </Select>
              </Field>
              {info?.usesDates && (
                <Field label="Dates">
                  <DateRange bothNeeded from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to) }} />
                </Field>
              )}
              {info?.usesMaterial && (
                <Field label="Material">
                  <Select value={materialId} onChange={(e) => setMaterialId(e.target.value)}>
                    <option value="">All materials</option>
                    {(materials.data?.items ?? []).map((m) => <option key={m.id} value={m.id}>{`${m.code} · ${m.name}`}</option>)}
                  </Select>
                </Field>
              )}
            </Toolbar>
            {!info ? (
              <State title={none ? 'No reports for you' : 'Choose a report'} description={none ? 'Ask your Owner for access.' : 'Reports are grouped by area in the list above.'} />
            ) : result.isLoadingError ? (
              <State kind="error" title="Could not run this report" action={<Button onClick={() => void result.refetch()}>Try again</Button>} />
            ) : (
              <div className={styles.stack}>
                {/* The dates in full: a printed report must say them, not “This month”. */}
                <p>{info.description}{info.usesDates && <> <strong>{datesText({ from, to })}</strong></>}</p>
                <DataTable
                  caption={info.name}
                  columns={columns}
                  data={rows}
                  getRowId={(r) => r.id}
                  loading={result.isFetching && !data}
                  empty={<State title="Nothing in these dates" description="Try other dates." />}
                />
                {data && data.rows.length > SCREEN_ROWS && <p>{`Showing the first ${SCREEN_ROWS} of ${data.rows.length} rows. Download the Excel file to get all of them.`}</p>}
              </div>
            )}
          </CardBody>
        </Card>
      )}
    </>
  )
}
