import { Fragment, useEffect, useState } from 'react'
import { useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Columns2, Copy, Plus, Trash2 } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, CardHeader, Checkbox, Dialog, Field, Input, MoneyInput, Notice, NumberInput, Select, Spinner, State, Textarea, useToast,
} from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { cx } from '../../shared/lib/cx'
import { formatINR } from '../../shared/lib/format'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { SCREENS, usePermission, usePermissions, type DataScope, type PermissionAction } from '../auth/permissions'
import { roleSchema, type RoleValues } from './schemas'
import {
  ACTIONS, createRole, deleteRole, describeGrant, describeLimit, getPermissionScreens, getRole, getRoles, ROLES_KEY, SCOPES, SCREENS_KEY, updateRole,
  USERS_KEY, USER_OPTIONS_KEY, type PermissionScreen, type Role, type RoleInput, type RoleListItem,
} from './usersApi'
import styles from './Roles.module.css'
import { saveProblem } from './saveProblem'

type Selection = { kind: 'role'; id: number } | { kind: 'new'; from: Role | null }

/**
 * Settings → Roles & permissions (task 0.8, spec §2.4). Decided 18 Nov 2026: role list on the left (a dropdown on
 * phones), the chosen role's grid on the right; "Save permissions" stays off until something changes. Copy opens a
 * filled-in new role; Compare shows two roles side by side. The Owner role is always full access and fixed.
 */
export function RolesSection() {
  const canCreate = usePermission(SCREENS.settingsUsers, 'create')
  const roles = useQuery({ queryKey: ROLES_KEY, queryFn: ({ signal }) => getRoles(signal) })
  const screens = useQuery({ queryKey: SCREENS_KEY, queryFn: ({ signal }) => getPermissionScreens(signal), staleTime: Infinity })
  const [selection, setSelection] = useState<Selection | null>(null)
  const [dirty, setDirty] = useState(false)
  const [pending, setPending] = useState<Selection | null>(null)
  const [comparing, setComparing] = useState<number | null>(null)

  const list = roles.data ?? []
  const current: Selection | null = selection ?? (list.length > 0 ? { kind: 'role', id: list[0].id } : null)
  const selectedId = current?.kind === 'role' ? current.id : null

  /** Asks before throwing away unsaved changes. */
  const choose = (next: Selection) => (dirty ? setPending(next) : (setSelection(next), setDirty(false)))

  if (roles.isLoadingError || screens.isLoadingError)
    return (
      <Card>
        <State kind="error" title="Could not load the roles" action={<Button onClick={() => void roles.refetch()}>Try again</Button>} />
      </Card>
    )

  return (
    <div className={styles.layout}>
      <Card className={styles.listCard}>
        <CardHeader
          title="Roles"
          actions={canCreate && <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => choose({ kind: 'new', from: null })}>New role</Button>}
        />
        <CardBody>
          {roles.isPending ? (
            <Spinner label="Loading the roles" />
          ) : (
            <>
              <ul className={styles.roleList}>
                {list.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      className={cx(styles.roleButton, selectedId === r.id && styles.selected)}
                      aria-current={selectedId === r.id ? 'true' : undefined}
                      onClick={() => choose({ kind: 'role', id: r.id })}
                    >
                      <span className={styles.roleName}>{r.name}</span>
                      <span className={styles.roleMeta}>{roleMeta(r)}</span>
                    </button>
                  </li>
                ))}
                {current?.kind === 'new' && (
                  <li>
                    <span className={cx(styles.roleButton, styles.selected)}>
                      <span className={styles.roleName}>New role</span>
                      <span className={styles.roleMeta}>Not saved yet</span>
                    </span>
                  </li>
                )}
              </ul>
              <div className={styles.rolePicker}>
                <Field label="Role">
                  <Select value={current?.kind === 'role' ? String(current.id) : 'new'} onChange={(e) => choose({ kind: 'role', id: Number(e.target.value) })}>
                    {current?.kind === 'new' && <option value="new">New role (not saved)</option>}
                    {list.map((r) => <option key={r.id} value={r.id}>{r.name} · {roleMeta(r)}</option>)}
                  </Select>
                </Field>
              </div>
            </>
          )}
        </CardBody>
      </Card>

      {current && screens.data ? (
        <RoleLoader
          key={current.kind === 'role' ? `role-${current.id}` : `new-${current.from?.id ?? 'blank'}`}
          selection={current}
          screens={screens.data}
          onDirtyChange={setDirty}
          onSelect={(next) => {
            setSelection(next)
            setDirty(false)
          }}
          onCopy={(role) => choose({ kind: 'new', from: role })}
          onCompare={(role) => setComparing(role.id)}
        />
      ) : (
        <Card>
          <CardBody>
            <Spinner label="Loading" />
          </CardBody>
        </Card>
      )}

      {pending && (
        <Dialog
          open
          onOpenChange={(open) => !open && setPending(null)}
          title="Discard your changes?"
          description="The permissions you changed on this role are not saved yet."
          footer={
            <>
              <Button variant="ghost" onClick={() => setPending(null)}>Keep editing</Button>
              <Button
                variant="danger"
                onClick={() => {
                  setSelection(pending)
                  setDirty(false)
                  setPending(null)
                }}
              >
                Discard changes
              </Button>
            </>
          }
        />
      )}
      {comparing !== null && screens.data && (
        <CompareDialog roles={list} screens={screens.data} firstId={comparing} onClose={() => setComparing(null)} />
      )}
    </div>
  )
}

const roleMeta = (r: RoleListItem) =>
  r.isFullAccess ? 'Full access, fixed' : `${r.userCount} active user${r.userCount === 1 ? '' : 's'}`

interface EditorProps {
  selection: Selection
  screens: PermissionScreen[]
  onDirtyChange: (dirty: boolean) => void
  /** Null = back to the first role. */
  onSelect: (next: Selection | null) => void
  onCopy: (role: Role) => void
  onCompare: (role: Role) => void
}

function RoleLoader(props: EditorProps) {
  const id = props.selection.kind === 'role' ? props.selection.id : null
  const { data, isLoadingError: isError } = useQuery({
    queryKey: [...ROLES_KEY, 'one', id],
    queryFn: ({ signal }) => getRole(id!, signal),
    enabled: id !== null,
  })
  if (id !== null && !data)
    return (
      <Card>
        {isError ? <State kind="error" title="Could not load this role" /> : <CardBody><Spinner label="Loading the role" /></CardBody>}
      </Card>
    )
  return <RoleEditor {...props} role={data ?? null} />
}

/** The grid as form values: one entry per screen, in the permission list's order. */
function toValues(role: Role | null, from: Role | null, screens: PermissionScreen[]): RoleValues {
  const source = role ?? from
  return {
    name: role ? role.name : from ? `${from.name} copy` : '',
    description: source?.description ?? '',
    canSeeCost: source?.canSeeCost ?? false,
    maxDiscountPercent: source?.maxDiscountPercent == null ? (source ? '' : '0') : String(source.maxDiscountPercent),
    poApprovalLimit: source?.poApprovalLimit == null ? (source ? '' : '0') : String(source.poApprovalLimit),
    grants: screens.map((s) => {
      const g = source?.grants.find((x) => x.screenKey === s.key)
      return { screenKey: s.key, actions: ACTIONS.map((a) => a.key).filter((a) => g?.actions.includes(a)), scope: g?.scope ?? (s.scoped ? 'Own' : 'All') }
    }),
  }
}

function RoleEditor({ selection, screens, role, onDirtyChange, onSelect, onCopy, onCompare }: EditorProps & { role: Role | null }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const canCreate = usePermission(SCREENS.settingsUsers, 'create')
  const canDelete = usePermission(SCREENS.settingsUsers, 'delete')
  const isNew = selection.kind === 'new'
  const from = selection.kind === 'new' ? selection.from : null
  const readOnly = role ? !role.canEdit : false
  const [problem, setProblem] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const form = useForm<RoleValues>({ resolver: zodResolver(roleSchema), defaultValues: toValues(role, from, screens) })
  const { isDirty, isSubmitting, errors } = form.formState
  const base = useFormBase(role, role?.id, isDirty)
  useEffect(() => form.reset(toValues(base, from, screens)), [base, from, screens, form])

  useEffect(() => onDirtyChange(isNew || isDirty), [isNew, isDirty, onDirtyChange])

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    const input: RoleInput = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      canSeeCost: v.canSeeCost,
      maxDiscountPercent: v.maxDiscountPercent === '' ? null : Number(v.maxDiscountPercent),
      poApprovalLimit: v.poApprovalLimit === '' ? null : Number(v.poApprovalLimit),
      grants: v.grants
        .filter((g) => g.actions.length > 0)
        .map((g) => ({ screenKey: g.screenKey, actions: g.actions as PermissionAction[], scope: g.scope })),
      version: base?.version ?? null,
    }
    try {
      const saved = await (role ? updateRole(role.id, input) : createRole(input))
      queryClient.setQueryData([...ROLES_KEY, 'one', saved.id], saved)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ROLES_KEY, exact: true }),
        queryClient.invalidateQueries({ queryKey: USER_OPTIONS_KEY }),
      ])
      toast({ tone: 'success', title: role ? 'Permissions saved' : 'Role added', description: 'They apply at each user\'s next click.' })
      if (role) form.reset(toValues(saved, null, screens))
      else onSelect({ kind: 'role', id: saved.id })
    } catch (err) {
      const { fields, message } = saveProblem(err, 'role')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof RoleValues, { message: text })
      setProblem(message)
    }
  })

  const remove = async () => {
    if (!role) return
    try {
      await deleteRole(role.id)
      setConfirmDelete(false)
      queryClient.removeQueries({ queryKey: [...ROLES_KEY, 'one', role.id] })
      await Promise.all([queryClient.invalidateQueries({ queryKey: ROLES_KEY }), queryClient.invalidateQueries({ queryKey: USERS_KEY })])
      toast({ tone: 'success', title: `${role.name} deleted` })
      onDirtyChange(false)
      onSelect(null)
    } catch (err) {
      setConfirmDelete(false)
      setProblem(err instanceof ApiError ? err.message : 'Something went wrong. Try again.')
    }
  }

  const title = role ? role.name : from ? `New role from ${from.name}` : 'New role'
  return (
    <Card className={styles.editor}>
      <CardHeader
        title={title}
        description={role?.isFullAccess ? 'Everything on every screen, with no limits.' : role?.isSystem ? 'A starting role: its name stays, its rights can change.' : undefined}
        actions={
          role && (
            <span className={styles.actions}>
              {canCreate && !role.isFullAccess && <Button size="sm" variant="ghost" icon={<Copy />} onClick={() => onCopy(role)}>Copy</Button>}
              <Button size="sm" variant="ghost" icon={<Columns2 />} onClick={() => onCompare(role)}>Compare</Button>
              {canDelete && role.canEdit && !role.isSystem && (
                <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => setConfirmDelete(true)}>Delete</Button>
              )}
            </span>
          )
        }
      />
      <CardBody>
        <form onSubmit={submit} noValidate className={styles.form}>
          {readOnly && role?.cannotEditReason && <Notice tone="info">{role.cannotEditReason}</Notice>}
          {problem && <Notice tone="bad">{problem}</Notice>}
          <fieldset disabled={readOnly} className={styles.fieldset}>
            <div className={styles.fields}>
              <Field label="Role name" required error={errors.name?.message} hint={role?.isSystem ? 'Starting roles keep their names.' : undefined}>
                <Input readOnly={role?.isSystem} autoFocus={isNew} {...form.register('name')} />
              </Field>
              <Field label="Description" error={errors.description?.message}>
                <Textarea rows={1} {...form.register('description')} />
              </Field>
              {role?.isFullAccess ? (
                <p className={styles.fixedLimits}>Sees cost · no discount limit · no PO approval limit</p>
              ) : (
                <>
                  <Field label="Max discount without approval" hint="Per cent. Blank = no limit." error={errors.maxDiscountPercent?.message}>
                    <NumberInput {...form.register('maxDiscountPercent')} />
                  </Field>
                  <Field label="PO approval limit" hint="Rupees. Blank = no limit." error={errors.poApprovalLimit?.message}>
                    <MoneyInput {...form.register('poApprovalLimit')} />
                  </Field>
                  <div className={styles.full}>
                    <Checkbox label="See cost" hint="Cost price, margin and supplier rates." {...form.register('canSeeCost')} />
                  </div>
                </>
              )}
            </div>
            <PermissionGrid form={form} screens={screens} readOnly={readOnly} />
          </fieldset>
          {!readOnly && (
            <div className={styles.saveBar}>
              <span className={styles.note}>Changes apply as soon as you save.</span>
              {isDirty && !isNew && (
                <Button variant="ghost" onClick={() => form.reset()}>Discard changes</Button>
              )}
              {isNew && <Button variant="ghost" onClick={() => onSelect(null)}>Cancel</Button>}
              <Button type="submit" variant="primary" disabled={!isNew && !isDirty} loading={isSubmitting}>
                {isNew ? 'Add role' : 'Save permissions'}
              </Button>
            </div>
          )}
        </form>
      </CardBody>
      {confirmDelete && role && (
        <Dialog
          open
          onOpenChange={(open) => !open && setConfirmDelete(false)}
          title={`Delete ${role.name}?`}
          description="Only a role that nobody has can be deleted."
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
              <Button variant="danger" onClick={() => void remove()}>Delete role</Button>
            </>
          }
        />
      )}
    </Card>
  )
}

/** Rows = screens grouped by area; columns = the seven actions and the data scope (decided 18 Nov 2026). */
function PermissionGrid({ form, screens, readOnly }: { form: UseFormReturn<RoleValues>; screens: PermissionScreen[]; readOnly: boolean }) {
  const grants = useWatch({ control: form.control, name: 'grants' })
  const groups = [...new Set(screens.map((s) => s.group))]
  // Screens of modules our team switched off (task 0.12): rights stay stored, but nobody can use them for now.
  const offScreens = usePermissions().data?.offScreens ?? []

  /** Ticking any action also ticks View (where the screen has it); unticking View clears the row (no access). */
  const toggle = (index: number, action: PermissionAction, on: boolean) => {
    const current = grants[index].actions
    const next = action === 'view' && !on ? [] : on ? [...current, action, ...(current.includes('view') ? [] : ['view'])] : current.filter((a) => a !== action)
    const offered = screens[index].actions
    form.setValue(`grants.${index}.actions`, ACTIONS.map((a) => a.key).filter((a) => next.includes(a) && offered.includes(a)), { shouldDirty: true })
  }

  return (
    <div className={styles.gridWrap}>
      <table className={styles.grid}>
        <caption className="sr-only">Permissions per screen</caption>
        <thead>
          <tr>
            <th scope="col" className={styles.screenCol}>Screen</th>
            {ACTIONS.map((a) => <th key={a.key} scope="col">{a.label}</th>)}
            <th scope="col">Records</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group}>
              <tr className={styles.groupRow}>
                <th scope="colgroup" colSpan={ACTIONS.length + 2}>{group}</th>
              </tr>
              {screens.map((s, i) =>
                s.group !== group ? null : (
                  <tr key={s.key} className={grants[i].actions.length === 0 || offScreens.includes(s.key) ? styles.noAccess : undefined}>
                    <th scope="row" className={styles.screenCol}>
                      {s.label}
                      {offScreens.includes(s.key) && <> <Badge variant="neutral">Module off</Badge></>}
                    </th>
                    {ACTIONS.map((a) => (
                      <td key={a.key} className={styles.cell}>
                        {s.actions.includes(a.key) ? (
                          <Checkbox
                            className={styles.tick}
                            label={<span className="sr-only">{`${s.label}: ${a.label}`}</span>}
                            checked={grants[i].actions.includes(a.key)}
                            onChange={(e) => toggle(i, a.key, e.target.checked)}
                          />
                        ) : (
                          <span className={styles.na} aria-label="Not used">·</span>
                        )}
                      </td>
                    ))}
                    <td className={styles.scopeCell}>
                      {s.scoped && grants[i].actions.length > 0 ? (
                        <Select
                          aria-label={`${s.label}: which records`}
                          disabled={readOnly}
                          value={grants[i].scope}
                          onChange={(e) => form.setValue(`grants.${i}.scope`, e.target.value as DataScope, { shouldDirty: true })}
                        >
                          {SCOPES.map((scope) => <option key={scope} value={scope}>{scope}</option>)}
                        </Select>
                      ) : (
                        <span className={styles.na}>{s.scoped ? '—' : s.key === SCREENS.dashboard || s.key === SCREENS.reports ? 'As each screen' : 'All'}</span>
                      )}
                    </td>
                  </tr>
                ),
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Two roles side by side; rows that differ are marked, with "Show only differences" (decided 18 Nov 2026). */
function CompareDialog({ roles, screens, firstId, onClose }: { roles: RoleListItem[]; screens: PermissionScreen[]; firstId: number; onClose: () => void }) {
  const [leftId, setLeftId] = useState(firstId)
  const [rightId, setRightId] = useState(() => roles.find((r) => r.id !== firstId && !r.isFullAccess)?.id ?? roles.find((r) => r.id !== firstId)?.id ?? firstId)
  const [onlyDiff, setOnlyDiff] = useState(true)
  const left = useQuery({ queryKey: [...ROLES_KEY, 'one', leftId], queryFn: ({ signal }) => getRole(leftId, signal) })
  const right = useQuery({ queryKey: [...ROLES_KEY, 'one', rightId], queryFn: ({ signal }) => getRole(rightId, signal) })

  const rows =
    left.data && right.data
      ? [
          ...screens.map((s) => {
            const a = describeGrant(left.data.grants.find((g) => g.screenKey === s.key), s.scoped)
            const b = describeGrant(right.data.grants.find((g) => g.screenKey === s.key), s.scoped)
            return { key: s.key, label: s.label, a, b }
          }),
          { key: 'cost', label: 'See cost', a: left.data.canSeeCost ? 'Yes' : 'No', b: right.data.canSeeCost ? 'Yes' : 'No' },
          {
            key: 'discount',
            label: 'Max discount',
            a: describeLimit(left.data.maxDiscountPercent, (v) => `${v}%`),
            b: describeLimit(right.data.maxDiscountPercent, (v) => `${v}%`),
          },
          {
            key: 'po',
            label: 'PO approval limit',
            a: describeLimit(left.data.poApprovalLimit, (v) => formatINR(v, { whole: true })),
            b: describeLimit(right.data.poApprovalLimit, (v) => formatINR(v, { whole: true })),
          },
        ]
      : []
  const shown = rows.filter((r) => !onlyDiff || r.a !== r.b)
  const picker = (value: number, set: (id: number) => void, label: string) => (
    <Field label={label}>
      <Select value={value} onChange={(e) => set(Number(e.target.value))}>
        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </Select>
    </Field>
  )

  return (
    <Dialog open wide onOpenChange={(open) => !open && onClose()} title="Compare roles" footer={<Button onClick={onClose}>Close</Button>}>
      <div className={styles.form}>
        <div className={styles.fields}>
          {picker(leftId, setLeftId, 'First role')}
          {picker(rightId, setRightId, 'Second role')}
        </div>
        <Checkbox label="Show only differences" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
        {!left.data || !right.data ? (
          <Spinner label="Loading the roles" />
        ) : shown.length === 0 ? (
          <State title="No differences" description="These two roles have the same rights." />
        ) : (
          <div className={styles.gridWrap}>
            <table className={cx(styles.grid, styles.compare)}>
              <caption className="sr-only">Rights of the two roles</caption>
              <thead>
                <tr>
                  <th scope="col" className={styles.screenCol}>Screen</th>
                  <th scope="col">{left.data.name}</th>
                  <th scope="col">{right.data.name}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.key} className={r.a !== r.b ? styles.diff : undefined}>
                    <th scope="row" className={styles.screenCol}>
                      {r.label}
                      {r.a !== r.b && <Badge variant="gold" className={styles.diffBadge}>Differs</Badge>}
                    </th>
                    <td>{r.a}</td>
                    <td>{r.b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Dialog>
  )
}
