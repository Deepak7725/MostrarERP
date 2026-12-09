import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { PackageMinus, PackagePlus, Plus, Trash2 } from 'lucide-react'
import { Button, DataTable, Dialog, Field, Input, Notice, Select, State, Textarea, useToast, type Column } from '../../shared/ui'
import { formatINR, formatNumber } from '../../shared/lib/format'
import { ORDERS_KEY } from '../orders/ordersApi'
import { saveProblem } from '../settings/saveProblem'
import {
  getJobMaterials, jobMaterialsKey, MATERIALS_KEY, moveJobMaterials, type JobMaterialLine, type JobMaterials as JobMaterialsData,
} from '../materials/materialsApi'
import quotationStyles from '../quotations/Quotations.module.css'
import { checkMoveRows, type Kind, type MoveChoice, type MoveRow } from './jobMaterialsRules'
import styles from './JobMoves.module.css'

/**
 * Job card → Materials tab (task 3.4): what was issued and returned, and the cost (with See cost). Issue while the job is not
 * Packed or Done; Return until Done. Each save goes straight into the stock ledger.
 */
export function JobMaterials({ jobCardId, jobNumber }: { jobCardId: number; jobNumber: string }) {
  const [kind, setKind] = useState<Kind | null>(null)
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: jobMaterialsKey(jobCardId),
    queryFn: ({ signal }) => getJobMaterials(jobCardId, signal),
  })
  if (isError) return <State kind="error" title="Could not load the materials" action={<Button onClick={() => void refetch()}>Try again</Button>} />

  const seeCost = data?.totalCost !== undefined
  const num = (n: number) => <span className={quotationStyles.num}>{formatNumber(n)}</span>
  const columns: Column<JobMaterialLine>[] = [
    {
      id: 'material',
      header: 'Material',
      primary: true,
      cell: (l) => (
        <span className={quotationStyles.person}>
          <span>{l.name}</span>
          <span className={quotationStyles.meta}>{l.code} · {l.unit}</span>
        </span>
      ),
    },
    { id: 'issued', header: 'Issued', align: 'end', cell: (l) => num(l.issued) },
    { id: 'returned', header: 'Returned', align: 'end', cell: (l) => num(l.returned) },
    { id: 'net', header: 'On the job', align: 'end', cell: (l) => num(l.net) },
    ...(seeCost ? [{ id: 'cost', header: 'Cost', align: 'end' as const, cell: (l: JobMaterialLine) => <span className={quotationStyles.num}>{formatINR(l.cost ?? 0)}</span> }] : []),
  ]

  return (
    <div className={styles.form}>
      {(data?.canIssue || data?.canReturn) && (
        <div className={styles.actions}>
          {data.canReturn && <Button size="sm" variant="secondary" icon={<PackagePlus />} onClick={() => setKind('return')}>Return</Button>}
          {data.canIssue && <Button size="sm" variant="primary" icon={<PackageMinus />} onClick={() => setKind('issue')}>Issue material</Button>}
        </div>
      )}
      <DataTable
        caption={`Materials on ${jobNumber}`}
        columns={columns}
        data={data?.lines ?? []}
        getRowId={(l) => String(l.materialId)}
        loading={isPending}
        empty={<State title="No material issued yet" description={data?.canIssue ? 'Issue material from the store as the work needs it.' : 'Material issued from the store shows here.'} />}
      />
      {seeCost && data.lines.length > 0 && <p>Material cost: <strong className={quotationStyles.num}>{formatINR(data.totalCost ?? 0)}</strong></p>}
      {kind && data && <MoveDialog jobCardId={jobCardId} jobNumber={jobNumber} kind={kind} data={data} onClose={() => setKind(null)} />}
    </div>
  )
}

function MoveDialog({ jobCardId, jobNumber, kind, data, onClose }: { jobCardId: number; jobNumber: string; kind: Kind; data: JobMaterialsData; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const choices: MoveChoice[] = kind === 'issue'
    ? data.choices.map((c) => ({ id: c.id, label: `${c.code} · ${c.name}`, unit: c.unit, available: c.stockOnHand }))
    : data.lines.filter((l) => l.net > 0).map((l) => ({ id: l.materialId, label: `${l.code} · ${l.name}`, unit: l.unit, available: l.net }))
  const [rows, setRows] = useState<MoveRow[]>([{ materialId: choices.length === 1 ? String(choices[0]!.id) : '', quantity: '' }])
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const change = (i: number, patch: Partial<MoveRow>) => setRows((all) => all.map((r, k) => (k === i ? { ...r, ...patch } : r)))

  const save = async () => {
    // Negative stock may be allowed in Settings; the server decides, so only the return limit is checked here.
    const found = checkMoveRows(rows, kind, choices, true)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    setProblem(null)
    try {
      const result = await moveJobMaterials(jobCardId, kind, rows.map((r) => ({ materialId: Number(r.materialId), quantity: Number(r.quantity) })), note.trim() || null)
      queryClient.setQueryData(jobMaterialsKey(jobCardId), result)
      await Promise.all([queryClient.invalidateQueries({ queryKey: MATERIALS_KEY }), queryClient.invalidateQueries({ queryKey: ORDERS_KEY })])
      toast({ tone: 'success', title: kind === 'issue' ? `Material issued to ${jobNumber}` : `Material returned from ${jobNumber}` })
      onClose()
    } catch (err) {
      const p = saveProblem(err, 'job card')
      setProblem(p.message ?? Object.values(p.fields)[0] ?? null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title={kind === 'issue' ? `Issue material to ${jobNumber}` : `Return material from ${jobNumber}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>{kind === 'issue' ? 'Issue' : 'Return'}</Button>
        </>
      }
    >
      <div className={styles.form}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        {choices.length === 0 && <Notice tone="warn">No active materials yet. Add them under Materials first.</Notice>}
        {rows.map((r, i) => {
          const choice = choices.find((c) => String(c.id) === r.materialId)
          return (
            <div key={i} className={styles.form}>
              <Field label="Material" required error={errors[`row.${i}.material`]}>
                <Select value={r.materialId} onChange={(e) => change(i, { materialId: e.target.value })}>
                  <option value="">Choose…</option>
                  {choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
              </Field>
              <Field
                label={choice ? `Quantity (${choice.unit})` : 'Quantity'}
                required
                error={errors[`row.${i}.quantity`]}
                hint={choice && (kind === 'issue' ? `${formatNumber(choice.available)} in stock` : `${formatNumber(choice.available)} on this job`)}
              >
                <Input inputMode="decimal" value={r.quantity} onChange={(e) => change(i, { quantity: e.target.value })} />
              </Field>
              {rows.length > 1 && (
                <div className={styles.actions}>
                  <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => setRows((all) => all.filter((_, k) => k !== i))}>Remove</Button>
                </div>
              )}
            </div>
          )
        })}
        {rows.length < choices.length && (
          <div>
            <Button size="sm" variant="ghost" icon={<Plus />} onClick={() => setRows((all) => [...all, { materialId: '', quantity: '' }])}>Add material</Button>
          </div>
        )}
        <Field label="Note" hint="Optional, shown in the stock ledger.">
          <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  )
}
