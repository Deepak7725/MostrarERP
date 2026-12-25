import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, CardHeader, Checkbox, DataTable, Dialog, Field, Input, Notice, Pagination, SearchInput, Select, State, Toolbar, useToast,
  type Column,
} from '../../shared/ui'
import { useSearchPause } from '../../shared/hooks/useSearchPause'
import { INDIAN_STATES, stateName } from '../../shared/lib/india'
import { SCREENS, usePermission } from '../auth/permissions'
import { blankToNull, BRANCHES_KEY, createBranch, getBranches, updateBranch, type Branch } from './settingsApi'
import { branchSchema, type BranchValues } from './schemas'
import styles from './Settings.module.css'
import { saveProblem } from './saveProblem'

/**
 * Settings → Branches (task 0.7, spec §2.2). Searched and paged on the server. Branches are switched off, never
 * deleted. Export to Excel arrives with the shared export in task 1.2 (decided 18 Nov 2026).
 */
export function BranchesSection() {
  const canEdit = usePermission(SCREENS.settingsCompany, 'edit')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [editing, setEditing] = useState<Branch | 'new' | null>(null)
  const searchFor = useSearchPause(search)
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...BRANCHES_KEY, { page, pageSize, search: searchFor }],
    queryFn: ({ signal }) => getBranches({ page, pageSize, search: searchFor }, signal),
    placeholderData: keepPreviousData,
  })

  const columns: Column<Branch>[] = [
    {
      id: 'name',
      header: 'Branch',
      primary: true,
      cell: (b) =>
        canEdit ? (
          <button type="button" className={styles.linkButton} onClick={() => setEditing(b)}>
            {b.name}
          </button>
        ) : (
          b.name
        ),
    },
    { id: 'code', header: 'Code', phone: 'plain', mono: true, value: (b) => b.code },
    { id: 'city', header: 'City', phone: 'plain', value: (b) => b.address.city ?? '' },
    { id: 'state', header: 'State', phone: 'plain', value: (b) => (b.stateCode ? stateName(b.stateCode) : 'Same as company') },
    { id: 'gstin', header: 'GSTIN', mono: true, value: (b) => b.gstin ?? '' },
    { id: 'status', header: 'Status', cell: (b) => <Badge variant={b.isActive ? 'ok' : 'neutral'}>{b.isActive ? 'Active' : 'Off'}</Badge> },
  ]

  return (
    <Card>
      <CardHeader
        title="Branches"
        description="Branches are switched off, never deleted. At least one stays active."
        actions={canEdit && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add branch</Button>}
      />
      <CardBody>
        <Toolbar>
          <SearchInput
            label="Search branches"
            placeholder="Name, code or city"
            value={search}
            onChange={(v) => {
              setSearch(v)
              setPage(1)
            }}
          />
        </Toolbar>
        {isError ? (
          <State kind="error" title="Could not load the branches" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <>
            <DataTable
              caption="Branches"
              columns={columns}
              data={data?.items ?? []}
              getRowId={(b) => String(b.id)}
              loading={isPending}
              empty={<State title={search ? 'No branch matches' : 'No branches yet'} />}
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
      {editing && <BranchDialog branch={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function BranchDialog({ branch, onClose }: { branch: Branch | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<BranchValues>({
    resolver: zodResolver(branchSchema),
    defaultValues: {
      name: branch?.name ?? '',
      code: branch?.code ?? '',
      line1: branch?.address.line1 ?? '',
      line2: branch?.address.line2 ?? '',
      city: branch?.address.city ?? '',
      pinCode: branch?.address.pinCode ?? '',
      stateCode: branch?.stateCode ?? '',
      gstin: branch?.gstin ?? '',
      phone: branch?.phone ?? '',
      isActive: branch?.isActive ?? true,
    },
  })
  const e = form.formState.errors

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    const input = {
      name: v.name.trim(),
      code: v.code.trim().toUpperCase(),
      address: { line1: blankToNull(v.line1), line2: blankToNull(v.line2), city: blankToNull(v.city), pinCode: blankToNull(v.pinCode) },
      stateCode: blankToNull(v.stateCode),
      gstin: blankToNull(v.gstin)?.toUpperCase() ?? null,
      phone: blankToNull(v.phone),
      isActive: v.isActive,
      version: branch?.version ?? null,
    }
    try {
      await (branch ? updateBranch(branch.id, input) : createBranch(input))
      await queryClient.invalidateQueries({ queryKey: BRANCHES_KEY })
      toast({ tone: 'success', title: branch ? 'Branch saved' : 'Branch added' })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'branch')
      for (const [key, text] of Object.entries(fields)) form.setError(key.replace(/^address\./, '') as keyof BranchValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title={branch ? `Edit ${branch.name}` : 'Add branch'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} onClick={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className={styles.dialogForm}>
        {problem && (
          <div className={styles.wide}>
            <Notice tone="bad">{problem}</Notice>
          </div>
        )}
        <Field label="Branch name" required error={e.name?.message}>
          <Input autoFocus placeholder="Thrissur" {...form.register('name')} />
        </Field>
        <Field label="Code" required hint="Letters and numbers, like HO or TCR." error={e.code?.message}>
          <Input className="mono" autoCapitalize="characters" maxLength={20} {...form.register('code')} />
        </Field>
        <Field label="Address line 1" hint="For your own use. Documents print the company's address and phone." className={styles.wide} error={e.line1?.message}>
          <Input {...form.register('line1')} />
        </Field>
        <Field label="Address line 2" className={styles.wide} error={e.line2?.message}>
          <Input {...form.register('line2')} />
        </Field>
        <Field label="City" error={e.city?.message}>
          <Input {...form.register('city')} />
        </Field>
        <Field label="PIN code" error={e.pinCode?.message}>
          <Input inputMode="numeric" maxLength={6} {...form.register('pinCode')} />
        </Field>
        <Field label="State" hint="Only if different from the company's." error={e.stateCode?.message}>
          <Select {...form.register('stateCode')}>
            <option value="">Same as company</option>
            {INDIAN_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="GSTIN" hint="Only if the branch is registered separately." error={e.gstin?.message}>
          <Input className="mono" autoCapitalize="characters" spellCheck={false} {...form.register('gstin')} />
        </Field>
        <Field label="Phone" error={e.phone?.message}>
          <Input type="tel" {...form.register('phone')} />
        </Field>
        <div className={styles.wide}>
          <Checkbox label="Active" hint="Switched-off branches stay in old records but cannot be chosen for new ones." {...form.register('isActive')} />
        </div>
      </form>
    </Dialog>
  )
}
