import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, CardHeader, Checkbox, DataTable, Dialog, Field, Input, Notice, NumberInput, Pagination, SearchInput, Select, State,
  Toolbar, useToast, type Column,
} from '../../shared/ui'
import { useSearchPause } from '../../shared/hooks/useSearchPause'
import { SCREENS, usePermission } from '../auth/permissions'
import { ConfirmDelete } from './ConfirmDelete'
import { saveProblem } from './saveProblem'
import { hsnSchema, taxRateSchema, type HsnValues, type TaxRateValues } from './schemas'
import {
  deleteHsnCode, deleteTaxRate, getHsnCodes, getRounding, getTaxRates, HSN_KEY, normalizeHsn, parseRate, ROUNDING_KEY, saveHsnCode, saveRounding,
  saveTaxRate, TAX_RATES_KEY, type HsnCode, type RoundingRule, type TaxRate,
} from './taxListsApi'
import styles from './Settings.module.css'

/** Settings → Tax (task 0.10, spec §2.6): GST rates, rounding, HSN/SAC codes. */
export function TaxSection() {
  return (
    <>
      <RatesCard />
      <RoundingCard />
      <HsnCard />
    </>
  )
}

const statusBadge = (isActive: boolean) => <Badge variant={isActive ? 'ok' : 'neutral'}>{isActive ? 'Active' : 'Off'}</Badge>

function RatesCard() {
  const canCreate = usePermission(SCREENS.settingsMasters, 'create')
  const canEdit = usePermission(SCREENS.settingsMasters, 'edit')
  const canDelete = usePermission(SCREENS.settingsMasters, 'delete')
  const queryClient = useQueryClient()
  const toast = useToast()
  const [editing, setEditing] = useState<TaxRate | 'new' | null>(null)
  const [deleting, setDeleting] = useState<TaxRate | null>(null)
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({ queryKey: TAX_RATES_KEY, queryFn: ({ signal }) => getTaxRates(signal) })

  const columns: Column<TaxRate>[] = [
    {
      id: 'name',
      header: 'Rate',
      primary: true,
      cell: (r) =>
        canEdit ? (
          <button type="button" className={styles.linkButton} onClick={() => setEditing(r)}>{r.name}</button>
        ) : (
          r.name
        ),
    },
    { id: 'use', header: 'Used', phone: 'plain', value: (r) => (r.inUse ? 'In use' : 'Not used yet') },
    { id: 'status', header: 'Status', cell: (r) => statusBadge(r.isActive) },
    {
      id: 'actions',
      header: 'Actions',
      align: 'end',
      cell: (r) =>
        canDelete && !r.inUse ? (
          <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${r.name}`} onClick={() => setDeleting(r)} />
        ) : null,
    },
  ]

  return (
    <Card>
      <CardHeader
        title="GST rates"
        description="Switched-off rates stay on old documents but can't be chosen for new ones. Once a rate is used, its % is locked."
        actions={canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add rate</Button>}
      />
      <CardBody>
        {isError ? (
          <State kind="error" title="Could not load the GST rates" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <DataTable caption="GST rates" columns={columns} data={data ?? []} getRowId={(r) => String(r.id)} loading={isPending} empty={<State title="No GST rates yet" />} />
        )}
      </CardBody>
      {editing && <RateDialog rate={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="Only a rate that is not used anywhere can be deleted."
          action="Delete rate"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteTaxRate(deleting.id)
            await queryClient.invalidateQueries({ queryKey: TAX_RATES_KEY })
            toast({ tone: 'success', title: 'Rate deleted' })
          }}
        />
      )}
    </Card>
  )
}

function RateDialog({ rate, onClose }: { rate: TaxRate | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<TaxRateValues>({
    resolver: zodResolver(taxRateSchema),
    defaultValues: { rate: rate ? String(rate.ratePercent) : '', isActive: rate?.isActive ?? true },
  })
  const e = form.formState.errors

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveTaxRate(rate?.id ?? null, { ratePercent: parseRate(v.rate) ?? 0, isActive: v.isActive, version: rate?.version ?? null })
      await queryClient.invalidateQueries({ queryKey: TAX_RATES_KEY })
      toast({ tone: 'success', title: rate ? 'Rate saved' : 'Rate added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'rate')
      if (fields.ratePercent) form.setError('rate', { message: fields.ratePercent })
      setProblem(message)
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={rate ? `Edit ${rate.name}` : 'Add GST rate'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} onClick={() => void submit()}>Save</Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field
          label="Rate (%)"
          required
          hint={rate?.inUse ? 'This rate is in use, so its % is locked. Add a new rate and switch this one off.' : 'For example 18, 5 or 0.25.'}
          error={e.rate?.message}
        >
          <NumberInput autoFocus={!rate?.inUse} readOnly={rate?.inUse} {...form.register('rate')} />
        </Field>
        <Checkbox label="Active" hint="Only active rates can be chosen for new documents and HSN codes." {...form.register('isActive')} />
      </form>
    </Dialog>
  )
}

const ROUNDING_LABELS: Record<RoundingRule, string> = { NearestRupee: 'Nearest rupee', None: 'No rounding' }

function RoundingCard() {
  const canEdit = usePermission(SCREENS.settingsMasters, 'edit')
  const queryClient = useQueryClient()
  const toast = useToast()
  const { data, isLoadingError: isError, refetch } = useQuery({ queryKey: ROUNDING_KEY, queryFn: ({ signal }) => getRounding(signal) })
  const [choice, setChoice] = useState<RoundingRule | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const value = choice ?? data?.rule ?? 'NearestRupee'

  const save = async () => {
    if (!data) return
    setSaving(true)
    setProblem(null)
    try {
      queryClient.setQueryData(ROUNDING_KEY, await saveRounding({ rule: value, version: data.version }))
      setChoice(null)
      toast({ tone: 'success', title: 'Rounding saved' })
    } catch (err) {
      setProblem(saveProblem(err, 'setting').message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Rounding" description="How grand totals are rounded on quotations, orders and invoices. A 'Round off' line shows the difference." />
      <CardBody>
        {isError ? (
          <State kind="error" title="Could not load the rounding rule" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <div className={styles.stack}>
            {problem && <Notice tone="bad">{problem}</Notice>}
            <Field label="Round totals to" hint="A change applies to documents saved after it. Saved documents keep their totals.">
              <Select value={value} disabled={!canEdit || !data} onChange={(ev) => setChoice(ev.target.value as RoundingRule)}>
                {(Object.keys(ROUNDING_LABELS) as RoundingRule[]).map((r) => (
                  <option key={r} value={r}>{ROUNDING_LABELS[r]}</option>
                ))}
              </Select>
            </Field>
            {canEdit && (
              <div className={styles.formActions}>
                <Button variant="primary" disabled={!data || value === data.rule} loading={saving} onClick={() => void save()}>Save rounding</Button>
              </div>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  )
}

function HsnCard() {
  const canCreate = usePermission(SCREENS.settingsMasters, 'create')
  const canEdit = usePermission(SCREENS.settingsMasters, 'edit')
  const canDelete = usePermission(SCREENS.settingsMasters, 'delete')
  const queryClient = useQueryClient()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [includeInactive, setIncludeInactive] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [editing, setEditing] = useState<HsnCode | 'new' | null>(null)
  const [deleting, setDeleting] = useState<HsnCode | null>(null)
  const searchFor = useSearchPause(search)
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...HSN_KEY, { page, pageSize, search: searchFor, includeInactive }],
    queryFn: ({ signal }) => getHsnCodes({ page, pageSize, search: searchFor, includeInactive }, signal),
    placeholderData: keepPreviousData,
  })

  const columns: Column<HsnCode>[] = [
    {
      id: 'code',
      header: 'Code',
      primary: true,
      mono: true,
      cell: (h) =>
        canEdit ? (
          <button type="button" className={styles.linkButton} onClick={() => setEditing(h)}>{h.code}</button>
        ) : (
          h.code
        ),
    },
    { id: 'type', header: 'Type', phone: 'plain', value: (h) => (h.isService ? 'SAC (service)' : 'HSN (goods)') },
    { id: 'description', header: 'Description', phone: 'plain', value: (h) => h.description },
    { id: 'rate', header: 'Usual GST', value: (h) => h.defaultTaxRateName ?? 'Not set' },
    { id: 'status', header: 'Status', cell: (h) => statusBadge(h.isActive) },
    {
      id: 'actions',
      header: 'Actions',
      align: 'end',
      cell: (h) =>
        canDelete && !h.inUse ? (
          <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${h.code}`} onClick={() => setDeleting(h)} />
        ) : null,
    },
  ]

  const first =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setPage(1)
    }

  return (
    <Card>
      <CardHeader
        title="HSN / SAC codes"
        description="Products and services take their code and usual GST rate from here. SAC codes (services) start with 99."
        actions={canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add code</Button>}
      />
      <CardBody>
        <Toolbar filtersOn={includeInactive ? 1 : 0}>
          <SearchInput label="Search codes" placeholder="Code or description" value={search} onChange={first(setSearch)} />
          <Checkbox label="Show switched-off codes" checked={includeInactive} onChange={(ev) => first(setIncludeInactive)(ev.target.checked)} />
        </Toolbar>
        {isError ? (
          <State kind="error" title="Could not load the codes" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <>
            <DataTable
              caption="HSN and SAC codes"
              columns={columns}
              data={data?.items ?? []}
              getRowId={(h) => String(h.id)}
              loading={isPending}
              empty={<State title={search ? 'No code matches' : 'No codes yet'} description={search ? undefined : 'Add the HSN and SAC codes Mostrar uses.'} />}
            />
            {data && data.total > 0 && (
              <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={first(setPageSize)} />
            )}
          </>
        )}
      </CardBody>
      {editing && <HsnDialog hsn={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.code}?`}
          description="Only a code that is not used anywhere can be deleted."
          action="Delete code"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteHsnCode(deleting.id)
            await queryClient.invalidateQueries({ queryKey: HSN_KEY })
            await queryClient.invalidateQueries({ queryKey: TAX_RATES_KEY })
            toast({ tone: 'success', title: 'Code deleted' })
          }}
        />
      )}
    </Card>
  )
}

function HsnDialog({ hsn, onClose }: { hsn: HsnCode | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const { data: rates } = useQuery({ queryKey: TAX_RATES_KEY, queryFn: ({ signal }) => getTaxRates(signal) })
  const form = useForm<HsnValues>({
    resolver: zodResolver(hsnSchema),
    defaultValues: {
      code: hsn?.code ?? '',
      description: hsn?.description ?? '',
      defaultTaxRateId: hsn?.defaultTaxRateId ? String(hsn.defaultTaxRateId) : '',
      isActive: hsn?.isActive ?? true,
    },
  })
  const e = form.formState.errors
  const code = normalizeHsn(useWatch({ control: form.control, name: 'code' }))
  // Active rates, plus the one the code already has even if it was switched off since.
  const choices = (rates ?? []).filter((r) => r.isActive || r.id === hsn?.defaultTaxRateId)

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveHsnCode(hsn?.id ?? null, {
        code: normalizeHsn(v.code) ?? v.code,
        description: v.description.trim(),
        defaultTaxRateId: v.defaultTaxRateId ? Number(v.defaultTaxRateId) : null,
        isActive: v.isActive,
        version: hsn?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: HSN_KEY })
      await queryClient.invalidateQueries({ queryKey: TAX_RATES_KEY })
      toast({ tone: 'success', title: hsn ? 'Code saved' : 'Code added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'code')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof HsnValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={hsn ? `Edit ${hsn.code}` : 'Add HSN / SAC code'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} onClick={() => void submit()}>Save</Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field
          label="Code"
          required
          hint={code ? (code.startsWith('99') ? 'SAC code: a service.' : 'HSN code: goods.') : '4, 6 or 8 digits. SAC codes (services) start with 99.'}
          error={e.code?.message}
        >
          <Input autoFocus className="mono" inputMode="numeric" maxLength={11} spellCheck={false} {...form.register('code')} />
        </Field>
        <Field label="Description" required hint="A few words, like 'Paper boxes and cartons'." error={e.description?.message}>
          <Input maxLength={200} {...form.register('description')} />
        </Field>
        <Field label="Usual GST rate" hint="New lines with this code start with this rate." error={e.defaultTaxRateId?.message}>
          <Select {...form.register('defaultTaxRateId')}>
            <option value="">Not set</option>
            {choices.map((r) => (
              <option key={r.id} value={r.id}>{r.isActive ? r.name : `${r.name} (off)`}</option>
            ))}
          </Select>
        </Field>
        <Checkbox label="Active" hint="Switched-off codes stay on old records but can't be chosen for new ones." {...form.register('isActive')} />
      </form>
    </Dialog>
  )
}
