import { apiFetch, downloadFile, queryString } from '../../shared/api/http'
import type { DataScope, PermissionAction } from '../auth/permissions'
import type { Paged } from './settingsApi'

// API types for Settings → Users and Roles & permissions (task 0.8). Same shapes as Application/Settings/UsersRolesContracts.cs.

export interface UserListItem {
  id: number
  fullName: string
  email: string
  mobile: string | null
  roles: string[]
  defaultBranch: string | null
  isActive: boolean
  isLocked: boolean
  lastSignInAtUtc: string | null
}

export interface User {
  id: number
  fullName: string
  email: string
  mobile: string | null
  roleIds: number[]
  defaultBranchId: number | null
  allowedBranchIds: number[]
  isActive: boolean
  isLocked: boolean
  mustChangePassword: boolean
  lastSignInAtUtc: string | null
  version: number
  /** Why I may not change this user or reset their password; null = I may (task F.50). */
  cannotEditReason: string | null
}

export interface UserInput {
  fullName: string
  email: string
  mobile: string
  roleIds: number[]
  defaultBranchId: number
  allowedBranchIds: number[]
  isActive: boolean
  password: string | null
  version: number | null
}

export interface UserFormOptions {
  roles: Array<{ id: number; name: string; isFullAccess: boolean }>
  branches: Array<{ id: number; name: string; code: string; isActive: boolean }>
  /** Task K.7: active users, and the most the company may have; null = no limit. */
  activeUsers: number
  maxActiveUsers: number | null
}

export interface UserListParams {
  page: number
  pageSize: number
  sort: string
  search: string
  roleId: string
  branchId: string
  includeInactive: boolean
}

export interface RoleListItem {
  id: number
  name: string
  description: string | null
  isSystem: boolean
  isFullAccess: boolean
  userCount: number
}

export interface RoleGrant {
  screenKey: string
  actions: PermissionAction[]
  scope: DataScope
}

export interface Role {
  id: number
  name: string
  description: string | null
  isSystem: boolean
  isFullAccess: boolean
  canSeeCost: boolean
  maxDiscountPercent: number | null
  poApprovalLimit: number | null
  grants: RoleGrant[]
  canEdit: boolean
  cannotEditReason: string | null
  version: number
}

export interface RoleInput {
  name: string
  description: string | null
  canSeeCost: boolean
  maxDiscountPercent: number | null
  poApprovalLimit: number | null
  grants: RoleGrant[]
  version: number | null
}

/** A row of the permission grid: the screen and the actions it offers. */
export interface PermissionScreen {
  key: string
  group: string
  label: string
  actions: PermissionAction[]
  scoped: boolean
}

/** Grid columns, in order. */
export const ACTIONS: Array<{ key: PermissionAction; label: string }> = [
  { key: 'view', label: 'View' },
  { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
  { key: 'approve', label: 'Approve' },
  { key: 'export', label: 'Export' },
  { key: 'print', label: 'Print' },
]

export const SCOPES: DataScope[] = ['Own', 'Branch', 'All']

export const USERS_KEY = ['settings', 'users'] as const
export const USER_OPTIONS_KEY = ['settings', 'users', 'options'] as const
export const ROLES_KEY = ['settings', 'roles'] as const
export const SCREENS_KEY = ['settings', 'roles', 'screens'] as const

function usersQuery(p: Omit<UserListParams, 'page' | 'pageSize'>) {
  return { sort: p.sort, search: p.search, roleId: p.roleId, branchId: p.branchId, includeInactive: p.includeInactive }
}

export function getUsers(p: UserListParams, signal?: AbortSignal) {
  return apiFetch<Paged<UserListItem>>(`/api/settings/users?${queryString({ page: p.page, pageSize: p.pageSize, ...usersQuery(p) })}`, { signal })
}

/** Excel file of the list as filtered on screen; `columns` = the server's column keys in screen order. */
export function exportUsers(p: Omit<UserListParams, 'page' | 'pageSize'>, columns: string[]) {
  return downloadFile(`/api/settings/users/export?${queryString({ ...usersQuery(p), columns: columns.join(',') })}`)
}

export const getUserOptions = (signal?: AbortSignal) => apiFetch<UserFormOptions>('/api/settings/users/options', { signal })
export const getUser = (id: number, signal?: AbortSignal) => apiFetch<User>(`/api/settings/users/${id}`, { signal })
export const createUser = (input: UserInput) => apiFetch<User>('/api/settings/users', { body: input })
export const updateUser = (id: number, input: UserInput) => apiFetch<User>(`/api/settings/users/${id}`, { method: 'PUT', body: input })
export const resetPassword = (id: number, password: string) =>
  apiFetch<void>(`/api/settings/users/${id}/reset-password`, { body: { password } })

export const getPermissionScreens = (signal?: AbortSignal) => apiFetch<PermissionScreen[]>('/api/settings/roles/screens', { signal })
export const getRoles = (signal?: AbortSignal) => apiFetch<RoleListItem[]>('/api/settings/roles', { signal })
export const getRole = (id: number, signal?: AbortSignal) => apiFetch<Role>(`/api/settings/roles/${id}`, { signal })
export const createRole = (input: RoleInput) => apiFetch<Role>('/api/settings/roles', { body: input })
export const updateRole = (id: number, input: RoleInput) => apiFetch<Role>(`/api/settings/roles/${id}`, { method: 'PUT', body: input })
export const deleteRole = (id: number) => apiFetch<void>(`/api/settings/roles/${id}`, { method: 'DELETE' })

/** "View, Create, Edit · Own" for one grid row; "—" when the role has no access. */
export function describeGrant(grant: RoleGrant | undefined, scoped: boolean): string {
  if (!grant || grant.actions.length === 0) return '—'
  const actions = ACTIONS.filter((a) => grant.actions.includes(a.key)).map((a) => a.label).join(', ')
  return scoped ? `${actions} · ${grant.scope}` : actions
}

/** A limit shown in words: blank means "no limit". */
export const describeLimit = (value: number | null, format: (v: number) => string) => (value === null ? 'No limit' : format(value))
