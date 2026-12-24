import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, CardHeader, Checkbox, DataTable, Dialog, Field, Input, Notice, NumberInput, Select, Skeleton, State, useToast,
  type Column,
} from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { SCREENS, usePermission } from '../auth/permissions'
import { ConfirmDelete } from './ConfirmDelete'
import { saveProblem } from './saveProblem'
import { stageSchema, workflowRulesSchema, type StageValues, type WorkflowRulesValues } from './schemas'
import {
  deleteStage, formatDays, getRules, getStages, getStatuses, moveStage, parseHalfDays, RULES_KEY, saveRules, saveStage, saveStatuses, STAGES_KEY,
  STATUSES_KEY, type ProductionStage, type StatusRecord, type WorkflowRules,
} from './workflowApi'
import styles from './Settings.module.css'

/** Settings → Workflow (task 0.11, spec §2.8): rules, production stages, status names. */
export function WorkflowSection() {
  return (
    <div className={styles.stack}>
      <RulesCard />
      <StagesCard />
      <StatusNamesCard />
    </div>
  )
}

const toValues = (r: WorkflowRules): WorkflowRulesValues => ({
  quoteValidityDays: String(r.quoteValidityDays),
  advancePercent: String(r.advancePercent),
  allowNegativeStock: r.allowNegativeStock,
  followUpRequired: r.followUpRequired,
  maxAttachmentMb: String(r.maxAttachmentMb),
})

function RulesCard() {
  const canEdit = usePermission(SCREENS.settingsWorkflow, 'edit')
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const { data, isLoadingError: isError, refetch } = useQuery({ queryKey: RULES_KEY, queryFn: ({ signal }) => getRules(signal) })
  const form = useForm<WorkflowRulesValues>({
    resolver: zodResolver(workflowRulesSchema),
    defaultValues: { quoteValidityDays: '15', advancePercent: '0', allowNegativeStock: false, followUpRequired: true, maxAttachmentMb: '10' },
  })
  const e = form.formState.errors
  const base = useFormBase(data, 'rules', form.formState.isDirty)
  useEffect(() => {
    if (base) form.reset(toValues(base))
  }, [base, form])

  const submit = form.handleSubmit(async (v) => {
    if (!base) return
    setProblem(null)
    try {
      const saved = await saveRules({
        quoteValidityDays: Number(v.quoteValidityDays),
        advancePercent: Number(v.advancePercent),
        allowNegativeStock: v.allowNegativeStock,
        followUpRequired: v.followUpRequired,
        maxAttachmentMb: Number(v.maxAttachmentMb),
        version: base.version,
      })
      form.reset(v) // nothing unsaved now, so the saved copy is taken
      queryClient.setQueryData(RULES_KEY, saved)
      toast({ tone: 'success', title: 'Workflow rules saved' })
    } catch (err) {
      const { fields, message } = saveProblem(err, 'setting')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof WorkflowRulesValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Card>
      <CardHeader title="Rules" description="Used by quotations, job cards, stock and follow-ups as those modules arrive." />
      <CardBody>
        {isError ? (
          <State kind="error" title="Could not load the rules" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : !data ? (
          <Skeleton height="8rem" />
        ) : (
          <form onSubmit={submit} noValidate>
            {problem && <Notice tone="bad">{problem}</Notice>}
            <fieldset disabled={!canEdit} className={styles.fieldset}>
              <div className={styles.grid}>
                <Field label="Quotation valid for (days)" required hint="A new quotation's validity date is this many days after its date." error={e.quoteValidityDays?.message}>
                  <NumberInput inputMode="numeric" maxLength={3} {...form.register('quoteValidityDays')} />
                </Field>
                <Field label="Advance before production (%)" required hint="Share of the order value paid before a job card can start. 0 = no rule. Nobody can start below it." error={e.advancePercent?.message}>
                  <NumberInput maxLength={6} {...form.register('advancePercent')} />
                </Field>
                <Field label="Largest attachment (MB)" required hint="Biggest photo or PDF that can be attached to a record." error={e.maxAttachmentMb?.message}>
                  <NumberInput inputMode="numeric" maxLength={2} {...form.register('maxAttachmentMb')} />
                </Field>
                <Checkbox label="Allow negative stock" hint="Let stock go below zero when material is issued before it is received." {...form.register('allowNegativeStock')} />
                <Checkbox label="Open leads need a next follow-up date" hint="A lead that is still open can't be saved without one." {...form.register('followUpRequired')} />
              </div>
            </fieldset>
            {canEdit && (
              <div className={styles.formActions}>
                <Button type="submit" variant="primary" disabled={!form.formState.isDirty} loading={form.formState.isSubmitting}>Save settings</Button>
              </div>
            )}
          </form>
        )}
      </CardBody>
    </Card>
  )
}

function StagesCard() {
  const canEdit = usePermission(SCREENS.settingsWorkflow, 'edit')
  const queryClient = useQueryClient()
  const toast = useToast()
  const [editing, setEditing] = useState<ProductionStage | 'new' | null>(null)
  const [deleting, setDeleting] = useState<ProductionStage | null>(null)
  const [moving, setMoving] = useState<number | null>(null)
  const stages = useQuery({ queryKey: STAGES_KEY, queryFn: ({ signal }) => getStages(signal) })
  const rows = stages.data ?? []
  const activeCount = rows.filter((s) => s.isActive).length

  const move = async (stage: ProductionStage, direction: 'up' | 'down') => {
    setMoving(stage.id)
    try {
      queryClient.setQueryData(STAGES_KEY, await moveStage(stage.id, direction))
    } catch {
      toast({ tone: 'error', title: 'Could not move the stage. Try again.' })
      await queryClient.invalidateQueries({ queryKey: STAGES_KEY })
    } finally {
      setMoving(null)
    }
  }

  const columns: Column<ProductionStage>[] = [
    { id: 'order', header: 'No.', align: 'end', value: (s) => rows.indexOf(s) + 1 },
    {
      id: 'name',
      header: 'Stage',
      primary: true,
      cell: (s) =>
        canEdit ? <button type="button" className={styles.linkButton} onClick={() => setEditing(s)}>{s.name}</button> : s.name,
    },
    { id: 'days', header: 'Standard time', align: 'end', value: (s) => formatDays(s.standardDays) },
    { id: 'qc', header: 'QC check', value: (s) => (s.isQc ? 'Yes' : '') },
    { id: 'status', header: 'Status', cell: (s) => <Badge variant={s.isActive ? 'ok' : 'neutral'}>{s.isActive ? 'On' : 'Off'}</Badge> },
    ...(canEdit
      ? [
          {
            id: 'actions',
            header: 'Actions',
            align: 'end' as const,
            cell: (s: ProductionStage) => {
              const at = rows.indexOf(s)
              const lastOn = s.isActive && activeCount === 1
              return (
                <span className={styles.rowEnd}>
                  <Button size="sm" variant="ghost" iconOnly icon={<ArrowUp />} aria-label={`Move ${s.name} up`} disabled={at === 0 || moving !== null} onClick={() => void move(s, 'up')} />
                  <Button size="sm" variant="ghost" iconOnly icon={<ArrowDown />} aria-label={`Move ${s.name} down`} disabled={at === rows.length - 1 || moving !== null} onClick={() => void move(s, 'down')} />
                  {!s.inUse && !lastOn && (
                    <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${s.name}`} onClick={() => setDeleting(s)} />
                  )}
                </span>
              )
            },
          },
        ]
      : []),
  ]

  return (
    <Card>
      <CardHeader
        title="Production stages"
        description="The steps every job card goes through, in order. A job is late when a stage takes longer than its standard time."
        actions={canEdit && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add stage</Button>}
      />
      <CardBody>
        {stages.isLoadingError ? (
          <State kind="error" title="Could not load the stages" action={<Button onClick={() => void stages.refetch()}>Try again</Button>} />
        ) : (
          <DataTable
            caption="Production stages"
            columns={columns}
            data={rows}
            getRowId={(s) => String(s.id)}
            loading={stages.isPending}
            empty={<State title="No stages yet" description="Add the first production stage." />}
          />
        )}
      </CardBody>
      {editing && <StageDialog stage={editing === 'new' ? null : editing} lastOn={editing !== 'new' && editing.isActive && activeCount === 1} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="Only a stage that no job card uses can be deleted."
          action="Delete stage"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteStage(deleting.id)
            await queryClient.invalidateQueries({ queryKey: STAGES_KEY })
            toast({ tone: 'success', title: `${deleting.name} deleted` })
          }}
        />
      )}
    </Card>
  )
}

function StageDialog({ stage, lastOn, onClose }: { stage: ProductionStage | null; lastOn: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<StageValues>({
    resolver: zodResolver(stageSchema),
    defaultValues: { name: stage?.name ?? '', standardDays: stage ? String(stage.standardDays) : '1', isActive: stage?.isActive ?? true, isQc: stage?.isQc ?? false },
  })
  const e = form.formState.errors

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveStage(stage?.id ?? null, {
        name: v.name.trim(),
        standardDays: parseHalfDays(v.standardDays)!,
        isActive: v.isActive,
        isQc: v.isQc,
        version: stage?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: STAGES_KEY })
      toast({ tone: 'success', title: stage ? 'Stage saved' : 'Stage added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'stage')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof StageValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={stage ? `Edit ${stage.name}` : 'Add stage'}
      description={stage ? undefined : 'New stages go to the end. Move them with the arrows.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} onClick={() => void submit()}>Save</Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field label="Name" required error={e.name?.message}>
          <Input autoFocus maxLength={100} {...form.register('name')} />
        </Field>
        <Field label="Standard days" required hint="Half days allowed, for example 0.5 or 1.5." error={e.standardDays?.message}>
          <NumberInput maxLength={5} {...form.register('standardDays')} />
        </Field>
        <Checkbox label="QC check" hint="On the Production board this stage gets Pass / Rework instead of Done." {...form.register('isQc')} />
        {lastOn ? (
          <Notice tone="info">This is the only stage that is on, so it stays on.</Notice>
        ) : (
          <Checkbox label="On" hint="Switched-off stages are skipped on new job cards." {...form.register('isActive')} />
        )}
      </form>
    </Dialog>
  )
}

function StatusNamesCard() {
  const canEdit = usePermission(SCREENS.settingsWorkflow, 'edit')
  const queryClient = useQueryClient()
  const toast = useToast()
  const records = useQuery({ queryKey: STATUSES_KEY, queryFn: ({ signal }) => getStatuses(signal) })
  const [recordKey, setRecordKey] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const record: StatusRecord | undefined = records.data?.find((r) => r.key === recordKey) ?? records.data?.[0]

  const current = (key: string) => record?.statuses.find((s) => s.key === key)?.customName ?? ''
  const value = (key: string) => drafts[key] ?? current(key)
  const changed = !!record && record.statuses.some((s) => value(s.key).trim() !== current(s.key))

  const pick = (key: string) => {
    setRecordKey(key)
    setDrafts({})
    setErrors({})
    setProblem(null)
  }

  const save = async () => {
    if (!record) return
    setSaving(true)
    setErrors({})
    setProblem(null)
    const names = record.statuses.map((s) => ({ key: s.key, customName: value(s.key).trim() || null }))
    try {
      const saved = await saveStatuses(record.key, names)
      queryClient.setQueryData<StatusRecord[]>(STATUSES_KEY, (old) => old?.map((r) => (r.key === saved.key ? saved : r)))
      setDrafts({})
      toast({ tone: 'success', title: `${record.name} status names saved` })
    } catch (err) {
      const fields = err instanceof ApiError ? err.fieldErrors : {}
      const byKey: Record<string, string> = {}
      for (const [field, text] of Object.entries(fields)) {
        const match = /^names\[(\d+)\]/.exec(field)
        if (match) byKey[names[Number(match[1])]?.key ?? ''] = text
      }
      setErrors(byKey)
      setProblem(Object.keys(byKey).length > 0 ? null : saveProblem(err, 'setting').message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Status names" description="Change the name shown for a status. The step itself and its order stay the same. Leave a box empty to keep the standard name." />
      <CardBody>
        {records.isLoadingError ? (
          <State kind="error" title="Could not load the status names" action={<Button onClick={() => void records.refetch()}>Try again</Button>} />
        ) : !record ? (
          <Skeleton height="8rem" />
        ) : (
          <div className={styles.stack}>
            <Field label="Record">
              <Select value={record.key} onChange={(ev) => pick(ev.target.value)}>
                {records.data?.map((r) => (
                  <option key={r.key} value={r.key}>{r.name}</option>
                ))}
              </Select>
            </Field>
            {problem && <Notice tone="bad">{problem}</Notice>}
            <fieldset disabled={!canEdit} className={styles.fieldset}>
              <div className={styles.grid}>
                {record.statuses.map((s) => (
                  <Field key={s.key} label={s.defaultName} error={errors[s.key]}>
                    <Input
                      maxLength={40}
                      placeholder={s.defaultName}
                      value={value(s.key)}
                      onChange={(ev) => setDrafts((d) => ({ ...d, [s.key]: ev.target.value }))}
                    />
                  </Field>
                ))}
              </div>
            </fieldset>
            {canEdit && (
              <div className={styles.formActions}>
                <Button variant="primary" disabled={!changed} loading={saving} onClick={() => void save()}>Save status names</Button>
              </div>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  )
}
