import { useState } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, DataTable, Dialog, Field, Input, Notice, State, useToast, type Column } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { SCREENS, usePermission, usePermissions } from '../auth/permissions'
import { applyFormat, getNumbering, NUMBERING_KEY, saveNumbering, type NumberSeries } from './numberingApi'
import { numberingSchema, type NumberingValues } from './schemas'
import styles from './Settings.module.css'

/**
 * Settings → Numbering (task 0.9, spec §2.5). One row per document type, fixed list. Numbers never restart
 * (no financial years). Formats: anyone with Numbering "Edit"; next numbers: the Owner only.
 */
export function NumberingSection() {
  const canEdit = usePermission(SCREENS.settingsNumbering, 'edit')
  const [editing, setEditing] = useState<NumberSeries | null>(null)
  const { data, isPending, isError, refetch } = useQuery({ queryKey: NUMBERING_KEY, queryFn: ({ signal }) => getNumbering(signal) })

  const columns: Column<NumberSeries>[] = [
    {
      id: 'name',
      header: 'Document',
      primary: true,
      cell: (s) =>
        canEdit ? (
          <button type="button" className={styles.linkButton} onClick={() => setEditing(s)}>
            {s.name}
          </button>
        ) : (
          s.name
        ),
    },
    { id: 'format', header: 'Format', mono: true, value: (s) => s.format },
    {
      id: 'next',
      header: 'Next number',
      cell: (s) => (
        <span className={styles.person}>
          {s.counters.map((c) => (
            <span key={c.branchId ?? 0} className="mono">
              {s.perBranch && <span className={styles.muted}>{c.branchName}: </span>}
              {c.nextExample}
            </span>
          ))}
        </span>
      ),
    },
    {
      id: 'perBranch',
      header: 'Per branch',
      cell: (s) => <Badge variant={s.perBranch ? 'accent' : 'neutral'}>{s.perBranch ? 'Each branch' : 'All branches'}</Badge>,
    },
  ]

  return (
    <Card>
      <CardHeader
        title="Numbering"
        description="How each document is numbered. Numbers never restart and are never given twice."
      />
      <CardBody>
        {isError ? (
          <State kind="error" title="Could not load the numbering" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <DataTable
            caption="Number series"
            columns={columns}
            data={data ?? []}
            getRowId={(s) => s.type}
            loading={isPending}
            empty={<State title="No document types" />}
          />
        )}
      </CardBody>
      {editing && <NumberingDialog series={editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function NumberingDialog({ series, onClose }: { series: NumberSeries; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { data: permissions } = usePermissions()
  const isOwner = permissions?.isFullAccess ?? false
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<NumberingValues>({
    resolver: zodResolver(numberingSchema),
    defaultValues: {
      format: series.format,
      perBranch: series.perBranch,
      counters: series.counters.map((c) => ({ next: String(c.nextNumber), lastUsed: c.lastUsed })),
    },
  })
  const { fields } = useFieldArray({ control: form.control, name: 'counters' })
  const [format, perBranch, counters] = useWatch({ control: form.control, name: ['format', 'perBranch', 'counters'] })
  const switched = perBranch !== series.perBranch
  const formatChanged = format.trim() !== series.format
  const used = series.counters.some((c) => c.lastUsed !== null)
  const e = form.formState.errors

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    const nextNumbers = switched
      ? []
      : series.counters
          .map((c, i) => ({ branchId: c.branchId, nextNumber: Number(v.counters[i].next), version: c.version }))
          .filter((n, i) => n.nextNumber !== series.counters[i].nextNumber)
    try {
      await saveNumbering(series.type, { format: v.format.trim(), perBranch: v.perBranch, nextNumbers, version: series.version })
      await queryClient.invalidateQueries({ queryKey: NUMBERING_KEY })
      toast({ tone: 'success', title: `${series.name} numbering saved` })
      onClose()
    } catch (err) {
      const error = err instanceof ApiError ? err : new ApiError(0, { detail: 'Something went wrong. Try again.' })
      if (error.fieldErrors.format) form.setError('format', { message: error.fieldErrors.format })
      else
        setProblem(
          error.status === 409
            ? 'Someone else changed this numbering, or a document was just numbered. Close and open it again.'
            : error.message,
        )
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${series.name} numbering`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} disabled={!form.formState.isDirty} onClick={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field
          label="Format"
          required
          hint="{SEQ:4} is the number with 4 digits. {BR} is the branch code. Example: QT/{SEQ:4} gives QT/0001."
          error={e.format?.message}
        >
          <Input className="mono" autoCapitalize="characters" spellCheck={false} maxLength={30} {...form.register('format')} />
        </Field>
        <Checkbox
          label="Separate number for each branch"
          hint="Each branch counts on its own. Add {BR} to the format so numbers don't repeat."
          {...form.register('perBranch')}
        />
        {used && formatChanged && (
          <Notice tone="warn">Documents already numbered keep their numbers. New documents use the new format.</Notice>
        )}
        {switched ? (
          <Notice tone="info">
            Counting carries on after the highest number used so far. Save first, then open this again to set the next number
            {perBranch ? ' for each branch' : ''}.
          </Notice>
        ) : (
          fields.map((field, i) => {
            const counter = series.counters[i]
            const next = Number(counters[i]?.next)
            const example = Number.isInteger(next) && next > 0 ? applyFormat(format, next, counter.branchCode ?? 'BR') : '—'
            return (
              <Field
                key={field.id}
                label={counter.branchName ? `Next number, ${counter.branchName}` : 'Next number'}
                hint={
                  (isOwner ? '' : 'Only the Owner can change this. ') +
                  (counter.lastUsed === null ? 'No number used yet.' : `Last used: ${counter.lastUsed}.`) +
                  ` Next document: ${example}`
                }
                error={e.counters?.[i]?.next?.message}
              >
                <Input inputMode="numeric" className="mono" readOnly={!isOwner} {...form.register(`counters.${i}.next`)} />
              </Field>
            )
          })
        )}
      </form>
    </Dialog>
  )
}

