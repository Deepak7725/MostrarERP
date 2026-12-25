import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Download, FileCheck, Upload } from 'lucide-react'
import { Button, Card, CardBody, DataTable, Field, Input, Notice, PageHeader, Select, State, Toolbar, type Column } from '../../shared/ui'
import styles from './Import.module.css'
import { downloadTemplate, IMPORT_KINDS, runImport, type ImportError, type ImportKind, type ImportReport } from './importApi'

const ERROR_COLUMNS: Column<ImportError & { id: string }>[] = [
  { id: 'row', header: 'Row', primary: true, hideable: false, cell: (e) => (e.row === 0 ? 'File' : String(e.row)) },
  { id: 'column', header: 'Column', hideable: false, cell: (e) => e.column },
  { id: 'message', header: 'What to fix', hideable: false, cell: (e) => e.message },
]

/**
 * Data import (task 5.3, brief §11): download the Excel template, fill it, check it, then import it. A check keeps
 * nothing; the Import button appears only after a check with no errors. One error stops the whole file.
 */
export function ImportPage() {
  const client = useQueryClient()
  const [kind, setKind] = useState<ImportKind>('Customers')
  const [file, setFile] = useState<File | null>(null)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  const run = useMutation({
    mutationFn: (save: boolean) => runImport(kind, file as File, save),
    onSuccess: (result) => {
      setFailure(null)
      setReport(result)
      // The lists behind the import now have new rows.
      if (result.saved) void client.invalidateQueries()
    },
    onError: (e) => {
      setReport(null)
      setFailure(e instanceof Error ? e.message : 'The file could not be read.')
    },
  })

  const reset = () => {
    setReport(null)
    setFailure(null)
  }
  const checkedClean = report !== null && !report.saved && report.errors.length === 0
  const label = IMPORT_KINDS.find((k) => k.kind === kind)?.label ?? ''

  return (
    <>
      <PageHeader title="Data import" description="Bring Mostrar's old Excel lists into the ERP. Download the template, fill it, check it, then import." />
      <Card>
        <CardBody>
          <Toolbar
              actions={
                <Button variant="secondary" icon={<Download />} onClick={() => void downloadTemplate(kind)}>
                  Download template
                </Button>
              }
            >
              <Field label="What to import">
                <Select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as ImportKind)
                    reset()
                  }}
                >
                  {IMPORT_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
                </Select>
              </Field>
              <Field label="Excel file (.xlsx)">
                <Input
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null)
                    reset()
                  }}
                />
              </Field>
          </Toolbar>
          <div className={styles.body}>
            <p className={styles.help}>{IMPORT_KINDS.find((k) => k.kind === kind)?.help}</p>
            <div className={styles.buttons}>
              <Button icon={<FileCheck />} disabled={!file || run.isPending} onClick={() => run.mutate(false)}>
                Check the file
              </Button>
              {checkedClean && (
                <Button variant="primary" icon={<Upload />} disabled={run.isPending} onClick={() => run.mutate(true)}>
                  {`Import ${report.created} ${report.created === 1 ? 'row' : 'rows'}`}
                </Button>
              )}
            </div>

            {failure && <Notice tone="bad" title="The file was not accepted">{failure}</Notice>}
            {report?.saved && (
              <Notice tone="ok" title={`${label} imported`}>
                {`${report.created} added. Nothing was changed or overwritten.`}
              </Notice>
            )}
            {checkedClean && (
              <Notice tone="ok" title="No errors found">
                {`${report.rowsRead} rows read. Nothing is saved yet: press Import to add them.`}
              </Notice>
            )}
            {report && report.errors.length > 0 && (
              <>
                <Notice tone="bad" title={`${report.errors.length} ${report.errors.length === 1 ? 'problem' : 'problems'} found. Nothing was saved.`}>
                  Fix the rows in your Excel file, then check it again.
                </Notice>
                <DataTable
                  caption="Problems in the file"
                  columns={ERROR_COLUMNS}
                  data={report.errors.map((e, i) => ({ ...e, id: String(i) }))}
                  getRowId={(e) => e.id}
                  empty={<State title="No problems" />}
                />
              </>
            )}
            {report && report.notes.length > 0 && (
              <Notice tone="info" title="Also added to your lists">
                {report.notes.slice(0, 12).join(' ')}
                {report.notes.length > 12 && ` …and ${report.notes.length - 12} more.`}
              </Notice>
            )}
          </div>
        </CardBody>
      </Card>
    </>
  )
}
