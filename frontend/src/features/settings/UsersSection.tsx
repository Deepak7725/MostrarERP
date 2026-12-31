import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Pencil, Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, CardHeader, Checkbox, ColumnChooser, DataTable, Dialog, ExportButton, Field, Input, MoreMenu, Notice, Pagination, PasswordInput,
  SearchInput, Select, Spinner, State, Toolbar, useToast, filtersOn, type Column,
} from '../../shared/ui'
import { cx } from '../../shared/lib/cx'
import { formatDate } from '../../shared/lib/format'
import { PASSWORD_HINT } from '../../shared/lib/rules'
import { useListState } from '../../shared/hooks/useListState'
import { SCREENS, usePermission, usePermissions } from '../auth/permissions'
import { useSession } from '../auth/useSession'
import { resetPasswordSchema, userSchema, type UserValues } from './schemas'
import {
  createUser, exportUsers, getUser, getUserOptions, getUsers, resetPassword, ROLES_KEY, updateUser, USER_OPTIONS_KEY, USERS_KEY,
  type User, type UserFormOptions, type UserListItem,
} from './usersApi'
import styles from './Settings.module.css'
import { saveProblem } from './saveProblem'

/**
 * Settings → Users (task 0.8, spec §2.3). Searched, filtered and paged on the server. Users are switched off, never
 * deleted; the Owner types a temporary password (decided 18 Nov 2026). Uses the standard list kit (task 1.1): sortable
 * headers, Columns chooser, Export to Excel, last filters remembered on this device. At the user limit (task K.7) Add user
 * still opens: a switched-off user can be added, and the server refuses an active one with the reason.
 */
export function UsersSection() {
  const canCreate = usePermission(SCREENS.settingsUsers, 'create')
  const canEdit = usePermission(SCREENS.settingsUsers, 'edit')
  const canExport = usePermission(SCREENS.settingsUsers, 'export')
  const session = useSession()
  const list = useListState('settings.users', { filters: USER_FILTERS, sort: 'fullName' })
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [resetting, setResetting] = useState<UserListItem | null>(null)
  const { roleId, branchId, includeInactive } = list.filters
  const query = { sort: list.sort, search: list.searchFor, roleId, branchId, includeInactive }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...USERS_KEY, params],
    queryFn: ({ signal }) => getUsers(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: USER_OPTIONS_KEY, queryFn: ({ signal }) => getUserOptions(signal) })

  const columns: Column<UserListItem>[] = [
    {
      id: 'name',
      header: 'Name',
      primary: true,
      hideable: false,
      sortKey: 'fullName',
      cell: (u) => (
        <span className={styles.person}>
          {canEdit ? (
            <button type="button" className={styles.linkButton} onClick={() => setEditing(u.id)}>
              {u.fullName}
            </button>
          ) : (
            u.fullName
          )}
          <span className={styles.meta}>{u.email}</span>
          {u.mobile && <span className={styles.meta}>{u.mobile}</span>}
        </span>
      ),
    },
    {
      id: 'roles',
      header: 'Role and branch',
      phone: 'plain',
      cell: (u) => (
        <span className={styles.person}>
          {u.roles.join(', ')}
          {u.defaultBranch && <span className={styles.meta}>{u.defaultBranch}</span>}
        </span>
      ),
    },
    {
      id: 'lastSignIn',
      header: 'Last sign-in',
      sortKey: 'lastSignInAtUtc',
      cell: (u) => <span className={styles.nowrap}>{u.lastSignInAtUtc ? formatDate(u.lastSignInAtUtc) : 'Never'}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      sortKey: 'isActive',
      cell: (u) => (
        <span className={styles.row}>
          <Badge variant={u.isActive ? 'ok' : 'neutral'}>{u.isActive ? 'Active' : 'Off'}</Badge>
          {u.isLocked && <Badge variant="warn">Locked</Badge>}
        </span>
      ),
    },
    ...(canEdit
      ? [
          {
            id: 'actions',
            header: 'Actions',
            align: 'end' as const,
            hideable: false,
            cell: (u: UserListItem) => (
              <MoreMenu
                row={u.fullName}
                items={[
                  { label: 'Edit', icon: <Pencil />, onSelect: () => setEditing(u.id) },
                  u.id !== session.id && { label: 'Reset password', icon: <KeyRound />, onSelect: () => setResetting(u) },
                ]}
              />
            ),
          },
        ]
      : []),
  ]
  const hidden = list.hidden.filter((h) => columns.some((c) => c.id === h)) // Mobile and Branch were columns once
  const exportColumns = columns.filter((c) => !hidden.includes(c.id)).flatMap((c) => USER_EXPORT_KEYS[c.id] ?? [])

  return (
    <Card>
      <CardHeader
        title="Users"
        description="People who sign in. Users are switched off, never deleted, so their history stays."
        actions={
          <>
            {options?.maxActiveUsers != null && (
              <span className={styles.userLimit}>
                {canCreate && options.activeUsers > options.maxActiveUsers
                  ? `You have ${options.activeUsers} active users and the limit is ${options.maxActiveUsers}. Switch off ${options.activeUsers - options.maxActiveUsers + 1} before adding one, or contact support.`
                  : `${options.activeUsers} of ${options.maxActiveUsers} users${canCreate && options.activeUsers === options.maxActiveUsers ? '. Switch one off, or contact support to add more.' : ''}`}
              </span>
            )}
            {canCreate && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add user</Button>}
          </>
        }
      />
      <CardBody>
        <Toolbar
          filtersOn={filtersOn(list.filters, USER_FILTERS)}
          tools={
            <>
              {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
              <ColumnChooser columns={columns} hidden={hidden} onChange={list.setHidden} />
              {canExport && <ExportButton onExport={() => exportUsers(query, exportColumns)} />}
            </>
          }
        >
          <SearchInput label="Search users" placeholder="Name, email or mobile" value={list.search} onChange={list.setSearch} />
          <Select aria-label="Role" value={roleId} onChange={(e) => list.setFilters({ roleId: e.target.value })}>
            <option value="">All roles</option>
            {options?.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
          <Select aria-label="Branch" value={branchId} onChange={(e) => list.setFilters({ branchId: e.target.value })}>
            <option value="">All branches</option>
            {options?.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
          <Checkbox label="Show switched-off users" checked={includeInactive} onChange={(e) => list.setFilters({ includeInactive: e.target.checked })} />
        </Toolbar>
        {isError ? (
          <State kind="error" title="Could not load the users" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <>
            <DataTable
              caption="Users"
              columns={columns}
              hiddenColumns={hidden}
              sort={list.sort}
              onSortChange={list.setSort}
              data={data?.items ?? []}
              getRowId={(u) => String(u.id)}
              loading={isPending}
              empty={<State title={list.isFiltered ? 'No user matches' : 'No users yet'} />}
            />
            {data && data.total > 0 && (
              <Pagination page={list.page} pageSize={list.pageSize} total={data.total} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} />
            )}
          </>
        )}
      </CardBody>
      {editing !== null && options && <UserDialog userId={editing === 'new' ? null : editing} options={options} onClose={() => setEditing(null)} />}
      {resetting && <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />}
    </Card>
  )
}

const USER_FILTERS = { roleId: '', branchId: '', includeInactive: false }

/** Screen column → the server's export column keys (Application/Settings UserExport). */
const USER_EXPORT_KEYS: Record<string, string[]> = {
  name: ['fullName', 'email', 'mobile'],
  roles: ['roles', 'defaultBranch'],
  lastSignIn: ['lastSignInAtUtc'],
  status: ['status'],
}

/** Loads the user first when editing, so the form starts with the saved values. */
function UserDialog({ userId, options, onClose }: { userId: number | null; options: UserFormOptions; onClose: () => void }) {
  const { data: user, isLoadingError: isError } = useQuery({
    queryKey: [...USERS_KEY, 'one', userId],
    queryFn: ({ signal }) => getUser(userId!, signal),
    enabled: userId !== null,
    gcTime: 0,
  })
  if (userId !== null && !user)
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()} title="Edit user">
        {isError ? <Notice tone="bad">Could not load this user. Close and try again.</Notice> : <Spinner size={20} label="Loading the user" />}
      </Dialog>
    )
  return <UserForm user={user ?? null} options={options} onClose={onClose} />
}

function UserForm({ user: live, options, onClose }: { user: User | null; options: UserFormOptions; onClose: () => void }) {
  const [user] = useState(live) // as it was when the box opened (task F.48)
  const queryClient = useQueryClient()
  const toast = useToast()
  const session = useSession()
  const { data: permissions } = usePermissions()
  const iAmOwner = permissions?.isFullAccess ?? false
  const isSelf = user?.id === session.id
  // Nobody changes a person with more rights than their own (task F.50); non-Owners can't change their own roles (decided 18 Nov 2026).
  const locked = !!user?.cannotEditReason
  const rolesLocked = !iAmOwner && isSelf
  const [problem, setProblem] = useState<string | null>(user?.cannotEditReason ?? null)
  const form = useForm<UserValues>({
    resolver: zodResolver(userSchema(user === null)),
    defaultValues: {
      fullName: user?.fullName ?? '',
      email: user?.email ?? '',
      mobile: user?.mobile ?? '',
      roleIds: user?.roleIds ?? [],
      defaultBranchId: user?.defaultBranchId ? String(user.defaultBranchId) : options.branches.length === 1 ? String(options.branches[0].id) : '',
      allowedBranchIds: user?.allowedBranchIds ?? [],
      isActive: user?.isActive ?? true,
      password: '',
    },
  })
  const e = form.formState.errors
  const defaultBranch = useWatch({ control: form.control, name: 'defaultBranchId' })
  const branches = options.branches.filter((b) => b.isActive || b.id === user?.defaultBranchId || user?.allowedBranchIds.includes(b.id))

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    const input = {
      fullName: v.fullName.trim(),
      email: v.email.trim(),
      mobile: v.mobile.trim(),
      roleIds: v.roleIds,
      defaultBranchId: Number(v.defaultBranchId),
      allowedBranchIds: v.allowedBranchIds.filter((id) => id !== Number(v.defaultBranchId)),
      isActive: v.isActive,
      password: user ? null : v.password,
      version: user?.version ?? null,
    }
    try {
      await (user ? updateUser(user.id, input) : createUser(input))
      await Promise.all([queryClient.invalidateQueries({ queryKey: USERS_KEY }), queryClient.invalidateQueries({ queryKey: ROLES_KEY })])
      toast({
        tone: 'success',
        title: user ? 'User saved' : 'User added',
        description: user ? undefined : `Give ${input.fullName} the temporary password. They choose their own at first sign-in.`,
      })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'user')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof UserValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title={user ? `Edit ${user.fullName}` : 'Add user'}
      description={user ? `Last sign-in: ${user.lastSignInAtUtc ? formatDate(user.lastSignInAtUtc) : 'never'}` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={locked} loading={form.formState.isSubmitting} onClick={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate>
        <fieldset disabled={locked} className={styles.fieldset}>
          <div className={styles.dialogForm}>
            {problem && (
              <div className={styles.wide}>
                <Notice tone="bad">{problem}</Notice>
              </div>
            )}
            <Field label="Full name" required error={e.fullName?.message}>
              <Input autoFocus autoComplete="off" {...form.register('fullName')} />
            </Field>
            <Field label="Mobile" required hint="Can be used to sign in." error={e.mobile?.message}>
              <Input type="tel" inputMode="tel" placeholder="98470 12345" {...form.register('mobile')} />
            </Field>
            <Field label="Email" required hint="Can be used to sign in." className={styles.wide} error={e.email?.message}>
              <Input type="email" autoComplete="off" spellCheck={false} {...form.register('email')} />
            </Field>
            {!user && (
              <Field label="Temporary password" required hint={`${PASSWORD_HINT} The user changes it at first sign-in.`} className={styles.wide} error={e.password?.message}>
                <PasswordInput autoComplete="new-password" {...form.register('password')} />
              </Field>
            )}
            <Controller
              control={form.control}
              name="roleIds"
              render={({ field }) => (
                <fieldset className={cx(styles.fieldset, styles.wide)}>
                  <legend className={styles.label}>Roles <span className={styles.required}>*</span></legend>
                  <p className={styles.meta}>
                    {rolesLocked ? "You can't change your own roles. Ask your Owner." : 'Someone with two roles gets the most generous of each right.'}
                  </p>
                  <div className={styles.checkGrid}>
                    {options.roles.map((r) => (
                      <Checkbox
                        key={r.id}
                        label={r.name}
                        disabled={rolesLocked || (r.isFullAccess && !iAmOwner)}
                        checked={field.value.includes(r.id)}
                        onChange={(ev) => field.onChange(ev.target.checked ? [...field.value, r.id] : field.value.filter((id) => id !== r.id))}
                      />
                    ))}
                  </div>
                  {e.roleIds && <span className={styles.error} role="alert">{e.roleIds.message}</span>}
                </fieldset>
              )}
            />
            <Field label="Default branch" required hint="Used for new records and for 'Branch' data scope." error={e.defaultBranchId?.message}>
              <Select {...form.register('defaultBranchId')}>
                <option value="">Choose…</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
            {branches.length > 1 && (
              <Controller
                control={form.control}
                name="allowedBranchIds"
                render={({ field }) => (
                  <fieldset className={cx(styles.fieldset, styles.wide)}>
                    <legend className={styles.label}>Also works in</legend>
                    <p className={styles.meta}>"Branch" data scope also shows these branches' records.</p>
                    <div className={styles.checkGrid}>
                      {branches
                        .filter((b) => String(b.id) !== defaultBranch)
                        .map((b) => (
                          <Checkbox
                            key={b.id}
                            label={b.name}
                            checked={field.value.includes(b.id)}
                            onChange={(ev) => field.onChange(ev.target.checked ? [...field.value, b.id] : field.value.filter((id) => id !== b.id))}
                          />
                        ))}
                    </div>
                  </fieldset>
                )}
              />
            )}
            <div className={styles.wide}>
              <Checkbox
                label="Active"
                disabled={isSelf}
                hint={isSelf ? "You can't switch yourself off." : 'Switching a user off signs them out on every device at once.'}
                {...form.register('isActive')}
              />
            </div>
          </div>
        </fieldset>
      </form>
    </Dialog>
  )
}

function ResetPasswordDialog({ user, onClose }: { user: UserListItem; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const { data: full } = useQuery({ queryKey: [...USERS_KEY, 'one', user.id], queryFn: ({ signal }) => getUser(user.id, signal), gcTime: 0 })
  const locked = full?.cannotEditReason // said before a password is typed (task F.50)
  const form = useForm<{ password: string }>({ resolver: zodResolver(resetPasswordSchema), defaultValues: { password: '' } })

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await resetPassword(user.id, v.password)
      await queryClient.invalidateQueries({ queryKey: USERS_KEY })
      toast({ tone: 'success', title: 'Password reset', description: `Give ${user.fullName} the temporary password. They choose their own at the next sign-in.` })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'user')
      if (fields.password) form.setError('password', { message: fields.password })
      else setProblem(message)
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Reset password for ${user.fullName}`}
      description="They are signed out on every device, any lock is lifted, and they choose a new password at the next sign-in."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!!locked} loading={form.formState.isSubmitting} onClick={() => void submit()}>
            Reset password
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className={styles.stack}>
        {(locked || problem) && <Notice tone="bad">{locked || problem}</Notice>}
        <Field label="Temporary password" required hint={PASSWORD_HINT} error={form.formState.errors.password?.message}>
          <PasswordInput autoFocus disabled={!!locked} autoComplete="new-password" {...form.register('password')} />
        </Field>
      </form>
    </Dialog>
  )
}


