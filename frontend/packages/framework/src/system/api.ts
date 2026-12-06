import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http, isOptimisticLockError, type RequestOptions } from '../core/request'
import type { PageResult } from '../core/types/api'
import type { Option, RemoteOptions } from '../pro/schema-form/types'
import { tr } from '../i18n/translate'
import type {
  AuditChange,
  AuditLog,
  AuditLogQuery,
  PasswordLinkDelivery,
  PasswordLinkInfo,
  PasswordLinkResponse,
  PermissionGroup,
  Role,
  RoleCreateValues,
  RoleUpdateValues,
  SysUser,
  UserCreateValues,
  UserOption,
  UserOptionQuery,
  UserQuery,
  UserUpdateValues,
} from './types'

/** 设置密码链接（不需要登录）：打开链接时确认、设置密码 */
export const passwordLinkApi = {
  verify: (token: string) =>
    http.post<PasswordLinkInfo>('/auth/password-link/verify', { token }, { showError: false }),
  setPassword: (token: string, password: string) =>
    // 错误显示在表单中（密码不符合规则、链接已失效等）
    http.post<void>('/auth/password-link', { token, password }, { showError: false }),
}

export const systemApi = {
  users: {
    list: (query: UserQuery) => http.get<PageResult<SysUser>>('/system/users', query),
    detail: (id: string) => http.get<SysUser>(`/system/users/${id}`),
    options: (query: UserOptionQuery, opts?: RequestOptions) =>
      http.get<UserOption[]>('/system/users/options', query, opts),
    create: (data: UserCreateValues) => http.post<SysUser>('/system/users', data),
    update: (id: string, data: UserUpdateValues) => http.put<SysUser>(`/system/users/${id}`, data),
    remove: (id: string, version: number) =>
      http.delete<void>(`/system/users/${id}`, { searchParams: { version } }),
    /** 发出设置密码链接：没有密码时为邀请，有密码时为重置。之前未使用的链接失效 */
    passwordLink: (id: string, delivery: PasswordLinkDelivery) =>
      http.post<PasswordLinkResponse>(`/system/users/${id}/password-link`, { delivery }),
  },
  roles: {
    list: () => http.get<Role[]>('/system/roles'),
    create: (data: RoleCreateValues) => http.post<Role>('/system/roles', data),
    update: (id: string, data: RoleUpdateValues) => http.put<Role>(`/system/roles/${id}`, data),
    remove: (id: string, version: number) =>
      http.delete<void>(`/system/roles/${id}`, { searchParams: { version } }),
  },
  permissions: () => http.get<PermissionGroup[]>('/system/permissions'),
  audit: {
    list: (query: AuditLogQuery) => http.get<PageResult<AuditLog>>('/system/audit-logs', query),
    changesOfLog: (logId: string) => http.get<AuditChange[]>(`/system/audit-logs/${logId}/changes`),
    history: (entityType: string, entityId: string) =>
      http.get<AuditChange[]>('/system/audit-changes', { entityType, entityId }),
  },
}

const KEYS = {
  users: ['system-users'] as const,
  roles: ['system-roles'] as const,
  permissions: ['system-permissions'] as const,
  audit: ['system-audit'] as const,
}

/** 用户选项：显示为「灰色账号 + 姓名」，值为用户 ID */
export const userOption = (u: UserOption): Option => ({
  value: u.id,
  code: u.username,
  label: u.name,
})

/**
 * 选择用户的可搜索下拉框（远程搜索），值为用户 ID，显示为「账号 + 姓名」：
 * { name: 'ownerId', type: 'combobox', remote: userRemoteOptions }
 * 谁可以使用由后台 raku.system.user-options-permission 决定（默认 system:user:view），没有权限时下拉框显示「加载失败」
 */
export const userRemoteOptions: RemoteOptions = {
  queryKey: [...KEYS.users, 'options'],
  // 搜索失败由下拉框内显示「加载失败」，不再弹出提示
  search: (keyword, signal) =>
    systemApi.users
      .options({ keyword }, { signal, showError: false })
      .then((list) => list.map(userOption)),
  resolve: (id, signal) =>
    systemApi.users.options({ ids: [id] }, { signal }).then((list) => list.map(userOption)[0]),
}

export const useUsers = (query: UserQuery) =>
  useQuery({
    queryKey: [...KEYS.users, 'list', query],
    queryFn: () => systemApi.users.list(query),
    placeholderData: keepPreviousData,
  })
/** 角色一览（需要 system:role:view 或 system:user:view）。没有权限时传 enabled: false，避免请求失败 */
export const useRoles = (options?: { enabled?: boolean }) =>
  useQuery({ queryKey: KEYS.roles, queryFn: systemApi.roles.list, enabled: options?.enabled })
export const usePermissionTree = () =>
  useQuery({ queryKey: KEYS.permissions, queryFn: systemApi.permissions })

export const useAuditLogs = (query: AuditLogQuery) =>
  useQuery({
    queryKey: [...KEYS.audit, 'list', query],
    queryFn: () => systemApi.audit.list(query),
    placeholderData: keepPreviousData,
  })
export const useAuditLogChanges = (logId?: string) =>
  useQuery({
    queryKey: [...KEYS.audit, 'log', logId],
    queryFn: () => systemApi.audit.changesOfLog(logId!),
    enabled: !!logId,
  })
/** 某条数据的修改历史 */
export const useChangeHistory = (entityType: string, entityId?: string) =>
  useQuery({
    queryKey: [...KEYS.audit, 'history', entityType, entityId],
    queryFn: () => systemApi.audit.history(entityType, entityId!),
    enabled: !!entityId,
  })

/** 写操作：成功提示 + 让相关列表失效 */
function useWrite<A, R>(
  fn: (args: A) => Promise<R>,
  invalidate: readonly (readonly string[])[],
  message: () => string,
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      toast.success(message())
      await Promise.all(invalidate.map((queryKey) => qc.invalidateQueries({ queryKey })))
    },
    // 已被他人修改：刷新列表，让用户重新打开时拿到最新数据和版本
    onError: async (e) => {
      if (isOptimisticLockError(e)) {
        await Promise.all(invalidate.map((queryKey) => qc.invalidateQueries({ queryKey })))
      }
    },
  })
}

/** 删除时传入列表行（需要 id、version） */
type Versioned = { id: string; version: number }

const created = () => tr('common.createSuccess')
const saved = () => tr('common.saveSuccess')
const deleted = () => tr('common.deleteSuccess')

export const useCreateUser = () => useWrite(systemApi.users.create, [KEYS.users], created)
export const useUpdateUser = () =>
  useWrite(
    ({ id, data }: { id: string; data: UserUpdateValues }) => systemApi.users.update(id, data),
    [KEYS.users],
    saved,
  )
export const useRemoveUser = () =>
  useWrite(
    ({ id, version }: Versioned) => systemApi.users.remove(id, version),
    [KEYS.users],
    deleted,
  )
/** 发出设置密码链接（结果在对话框中显示，不弹提示） */
export const usePasswordLink = () =>
  useMutation({
    mutationFn: ({ id, delivery }: { id: string; delivery: PasswordLinkDelivery }) =>
      systemApi.users.passwordLink(id, delivery),
  })

export const useCreateRole = () => useWrite(systemApi.roles.create, [KEYS.roles], created)
export const useUpdateRole = () =>
  useWrite(
    ({ id, data }: { id: string; data: RoleUpdateValues }) => systemApi.roles.update(id, data),
    [KEYS.roles],
    saved,
  )
export const useRemoveRole = () =>
  useWrite(
    ({ id, version }: Versioned) => systemApi.roles.remove(id, version),
    [KEYS.roles, KEYS.users],
    deleted,
  )
