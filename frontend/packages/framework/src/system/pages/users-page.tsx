import { formatDateTime } from '../../core/datetime'
import { useNavigate, useSearch } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { KeyRoundIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { useAuthStore } from '../../core/stores/auth'
import { Access } from '../../pro/access'
import { ConfirmButton } from '../../pro/confirm-button'
import { DataTable, DataTableColumnHeader, type DataTableColumnDef } from '../../pro/data-table'
import { ModalForm } from '../../pro/modal-form'
import { PageContainer } from '../../pro/page-container'
import type { FieldConfig } from '../../pro/schema-form'
import { SearchForm } from '../../pro/search-form'
import { mapToOptions, type StatusMap } from '../../pro/status-map'
import { EnumTag, StatusTag } from '../../pro/status-tag'
import { UpdatedInfo } from '../../pro/updated-info'
import { Button } from '../../ui/button'
import {
  useCreateUser,
  useRemoveUser,
  useResetPassword,
  useRoles,
  useUpdateUser,
  useUsers,
} from '../api'
import { usePasswordPolicy } from '../password-policy'
import { CheckboxList } from '../components'
import { SYSTEM_PERMISSIONS } from '../permissions'
import {
  USER_STATUSES,
  passwordResetSchema,
  userCreateSchema,
  userUpdateSchema,
  type AssignedRole,
  type SysUser,
  type UserStatus,
} from '../types'
import type { UserSearch } from '../search'

const STATUS_COLORS = { active: 'success', disabled: 'error' } as const
const EMPTY: SysUser[] = []

const toSorting = (sort?: string): SortingState => {
  if (!sort) return []
  const [id, dir] = sort.split('.')
  return [{ id, desc: dir === 'desc' }]
}

/** 用户管理页面（路由 /system/users，权限 system:user:view） */
/** 编辑表单：在修改请求之外增加只读显示的用户名 */
const userEditSchema = userUpdateSchema.extend({ username: z.string().optional() })

export function UsersPage() {
  const { t } = useTranslation()
  const search = useSearch({ strict: false }) as UserSearch
  const navigate = useNavigate()
  const currentUserId = useAuthStore((s) => s.user?.id)
  const { page = 1, pageSize = 10, sort, keyword, status, roleId } = search

  const { data, isFetching } = useUsers({ page, pageSize, sort, keyword, status, roleId })
  const { data: roles = [] } = useRoles()
  const create = useCreateUser()
  const update = useUpdateUser()
  const remove = useRemoveUser()
  const resetPassword = useResetPassword()
  usePasswordPolicy()

  /** null = 关闭；'new' = 新建；SysUser = 编辑 */
  const [editing, setEditing] = useState<SysUser | 'new' | null>(null)
  const [resetting, setResetting] = useState<SysUser | null>(null)

  const setSearch = (patch: Partial<UserSearch>) =>
    navigate({
      to: '.',
      search: ((prev: UserSearch) => ({ ...prev, ...patch })) as never,
      replace: true,
    })

  const statusMap = Object.fromEntries(
    USER_STATUSES.map((s) => [s, { label: t(`system.status.${s}`), color: STATUS_COLORS[s] }]),
  ) as StatusMap<UserStatus>
  const roleName = new Map(roles.map((r) => [r.id, r.name]))
  /** 自动分配的角色（只读）：角色名 + 来源 */
  const autoRoleTags = (auto: AssignedRole[]) =>
    auto.map((a) => (
      <span
        key={a.roleId}
        title={t('system.user.autoRoleSource', { source: a.source })}
        data-testid="auto-role"
      >
        <StatusTag color="default" dot={false}>
          {roleName.get(a.roleId) ?? a.roleId}
          <span className="text-muted-foreground">· {t('system.user.autoRole')}</span>
        </StatusTag>
      </span>
    ))
  const roleOptions = roles.map((r) => ({ value: r.id, label: r.name }))

  const f = (key: keyof typeof fieldKeys) => t(fieldKeys[key])

  const commonFields: FieldConfig<z.input<typeof userUpdateSchema>>[] = [
    { name: 'name', label: f('name') },
    { name: 'email', label: f('email'), placeholder: 'name@example.com' },
    { name: 'phone', label: f('phone') },
    {
      name: 'roleIds',
      label: f('roles'),
      span: 2,
      render: (field) => (
        <CheckboxList
          options={roleOptions}
          value={(field.value as string[]) ?? []}
          onChange={(v) => field.onChange(v)}
        />
      ),
    },
    { name: 'status', label: f('status'), type: 'radio', options: mapToOptions(statusMap) },
  ]
  // 编辑时用户名只读（登录账号，新建后不可修改）：仅用于显示，提交前去掉
  // 编辑时在角色下方只读显示自动分配的角色及来源
  const editFields = (user: SysUser): FieldConfig<z.input<typeof userEditSchema>>[] => [
    { name: 'username', label: f('username'), disabled: true, span: 2 },
    ...(commonFields as FieldConfig<z.input<typeof userEditSchema>>[]).map((field) =>
      field.name === 'roleIds' && user.autoRoles.length
        ? {
            ...field,
            description: (
              <span className="block space-y-1.5" data-testid="auto-roles">
                <span className="block">
                  {t('system.user.autoRoles')}：{t('system.user.autoRolesHint')}
                </span>
                <span className="flex flex-wrap gap-1">
                  {user.autoRoles.map((a) => (
                    <StatusTag key={a.roleId} color="default" dot={false}>
                      {roleName.get(a.roleId) ?? a.roleId}
                      <span className="text-muted-foreground">（{a.source}）</span>
                    </StatusTag>
                  ))}
                </span>
              </span>
            ),
          }
        : field,
    ),
  ]
  const createFields: FieldConfig<z.input<typeof userCreateSchema>>[] = [
    { name: 'username', label: f('username') },
    { name: 'password', label: f('password'), type: 'password' },
    ...(commonFields as FieldConfig<z.input<typeof userCreateSchema>>[]),
  ]

  const columns: DataTableColumnDef<SysUser>[] = [
    {
      accessorKey: 'username',
      meta: { title: f('username') },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('username')} />,
    },
    {
      accessorKey: 'name',
      meta: { title: f('name') },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('name')} />,
    },
    {
      id: 'roles',
      meta: { title: f('roles') },
      header: f('roles'),
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.roleIds.map((id) => (
            <StatusTag key={id} color="primary" dot={false}>
              {roleName.get(id) ?? id}
            </StatusTag>
          ))}
          {autoRoleTags(row.original.autoRoles)}
        </div>
      ),
    },
    {
      accessorKey: 'status',
      meta: { title: f('status') },
      header: f('status'),
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex gap-1">
          <EnumTag value={row.original.status} map={statusMap} />
          {row.original.locked && <StatusTag color="warning">{t('system.user.locked')}</StatusTag>}
        </div>
      ),
    },
    {
      accessorKey: 'lastLoginAt',
      meta: { title: f('lastLoginAt') },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('lastLoginAt')} />,
      cell: ({ row }) => formatDateTime(row.original.lastLoginAt),
    },
    {
      accessorKey: 'createdAt',
      meta: { title: f('createdAt') },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('createdAt')} />,
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    {
      accessorKey: 'updatedAt',
      meta: { title: t('common.lastUpdated') },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('common.lastUpdated')} />
      ),
      cell: ({ row }) => (
        <UpdatedInfo at={row.original.updatedAt} by={row.original.updatedByName} />
      ),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      meta: { width: 140, permission: SYSTEM_PERMISSIONS.userEdit },
      cell: ({ row }) => (
        <Access
          permission={SYSTEM_PERMISSIONS.userEdit}
          fallback={<span className="text-muted-foreground">-</span>}
        >
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.edit')}
              onClick={() => setEditing(row.original)}
            >
              <PencilIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('system.user.resetPassword')}
              onClick={() => setResetting(row.original)}
            >
              <KeyRoundIcon />
            </Button>
            {row.original.id !== currentUserId && (
              <ConfirmButton
                variant="ghost"
                size="icon-sm"
                aria-label={t('common.delete')}
                danger
                title={t('system.user.deleteConfirm', { name: row.original.name })}
                description={t('common.irreversible')}
                onConfirm={() => remove.mutateAsync(row.original)}
              >
                <Trash2Icon className="text-destructive" />
              </ConfirmButton>
            )}
          </div>
        </Access>
      ),
    },
  ]

  const editingUser = editing && editing !== 'new' ? editing : null

  return (
    <PageContainer
      title={t('system.user.title')}
      description={t('system.user.description')}
      extra={
        <Access permission={SYSTEM_PERMISSIONS.userEdit}>
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('system.user.create')}
          </Button>
        </Access>
      }
    >
      <SearchForm
        fields={[
          {
            name: 'keyword',
            label: t('system.user.keyword'),
            placeholder: t('system.user.keywordPlaceholder'),
          },
          { name: 'status', label: f('status'), type: 'select', options: mapToOptions(statusMap) },
          { name: 'roleId', label: f('roles'), type: 'select', options: roleOptions },
        ]}
        values={{ keyword, status, roleId }}
        onSearch={(v) => setSearch({ ...(v as Partial<UserSearch>), page: undefined })}
      />

      <DataTable
        columns={columns}
        data={data?.list ?? EMPTY}
        loading={isFetching}
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) => setSearch({ page: p.page, pageSize: p.pageSize })}
        sorting={toSorting(sort)}
        onSortingChange={(s) =>
          setSearch({
            sort: s[0] ? `${s[0].id}.${s[0].desc ? 'desc' : 'asc'}` : undefined,
            page: undefined,
          })
        }
      />

      {editing === 'new' && (
        <ModalForm
          title={t('system.user.create')}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          schema={userCreateSchema}
          fields={createFields}
          columns={2}
          widthClassName="sm:max-w-2xl"
          defaultValues={{
            username: '',
            password: '',
            name: '',
            email: '',
            phone: '',
            roleIds: [],
            status: 'active',
          }}
          onSubmit={(values) => create.mutateAsync(values)}
        />
      )}
      {editingUser && (
        <ModalForm
          title={t('system.user.editTitle', { name: editingUser.username })}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          schema={userEditSchema}
          fields={editFields(editingUser)}
          columns={2}
          widthClassName="sm:max-w-2xl"
          defaultValues={{
            username: editingUser.username,
            name: editingUser.name,
            email: editingUser.email ?? '',
            phone: editingUser.phone ?? '',
            roleIds: editingUser.roleIds,
            status: editingUser.status,
            version: editingUser.version,
          }}
          onSubmit={({ username: _username, ...data }) =>
            update.mutateAsync({ id: editingUser.id, data })
          }
        />
      )}
      <ModalForm
        title={resetting ? t('system.user.resetPasswordTitle', { name: resetting.name }) : ''}
        open={resetting !== null}
        onOpenChange={(o) => !o && setResetting(null)}
        schema={passwordResetSchema}
        fields={[{ name: 'password', label: t('system.password.new'), type: 'password' }]}
        defaultValues={{ password: '' }}
        onSubmit={(values) =>
          resetPassword.mutateAsync({ id: resetting!.id, password: values.password })
        }
      />
    </PageContainer>
  )
}

const fieldKeys = {
  username: 'system.user.fields.username',
  password: 'system.user.fields.password',
  name: 'system.user.fields.name',
  email: 'system.user.fields.email',
  phone: 'system.user.fields.phone',
  roles: 'system.user.fields.roles',
  status: 'system.user.fields.status',
  lastLoginAt: 'system.user.fields.lastLoginAt',
  createdAt: 'system.user.fields.createdAt',
} as const
