import { format } from 'date-fns'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Access } from '../../pro/access'
import { ConfirmButton } from '../../pro/confirm-button'
import { DataTable, type DataTableColumnDef } from '../../pro/data-table'
import { ModalForm } from '../../pro/modal-form'
import { PageContainer } from '../../pro/page-container'
import type { FieldConfig } from '../../pro/schema-form'
import { StatusTag } from '../../pro/status-tag'
import { Button } from '../../ui/button'
import { useCreateRole, usePermissionTree, useRemoveRole, useRoles, useUpdateRole } from '../api'
import { PermissionPicker } from '../components'
import { SYSTEM_PERMISSIONS } from '../permissions'
import { roleCreateSchema, roleUpdateSchema, type Role } from '../types'

const EMPTY: Role[] = []

/** 角色管理页面（路由 /system/roles，权限 system:role:view） */
/** 编辑表单：在修改请求之外增加只读显示的编码 */
const roleEditSchema = roleUpdateSchema.extend({ code: z.string().optional() })

export function RolesPage() {
  const { t } = useTranslation()
  const { data: roles, isFetching } = useRoles()
  const { data: groups = [] } = usePermissionTree()
  const create = useCreateRole()
  const update = useUpdateRole()
  const remove = useRemoveRole()
  const [editing, setEditing] = useState<Role | 'new' | null>(null)

  const labels = new Map(
    groups.flatMap((g) => g.permissions.map((p) => [p.code, `${g.label}·${p.label}`])),
  )
  const f = (key: 'code' | 'name' | 'description' | 'permissions') => t(`system.role.fields.${key}`)

  const permissionsField = (disabled: boolean) => ({
    name: 'permissions' as const,
    label: f('permissions'),
    span: 2 as const,
    description: disabled ? t('system.role.builtInHint') : undefined,
    render: (field: { value: unknown; onChange: (...e: unknown[]) => void }) => (
      <PermissionPicker
        groups={groups}
        value={(field.value as string[]) ?? []}
        onChange={(v) => field.onChange(v)}
        disabled={disabled}
      />
    ),
  })
  const updateFields = (builtIn: boolean): FieldConfig<z.input<typeof roleUpdateSchema>>[] => [
    { name: 'name', label: f('name') },
    { name: 'description', label: f('description'), type: 'textarea' },
    permissionsField(builtIn),
  ]
  // 编辑时编码只读（新建后不可修改）：仅用于显示，提交前去掉
  const editFields = (builtIn: boolean): FieldConfig<z.input<typeof roleEditSchema>>[] => [
    { name: 'code', label: f('code'), disabled: true },
    ...(updateFields(builtIn) as FieldConfig<z.input<typeof roleEditSchema>>[]),
  ]
  const createFields: FieldConfig<z.input<typeof roleCreateSchema>>[] = [
    { name: 'code', label: f('code'), description: t('system.role.codeHint') },
    ...(updateFields(false) as FieldConfig<z.input<typeof roleCreateSchema>>[]),
  ]

  const columns: DataTableColumnDef<Role>[] = [
    {
      accessorKey: 'name',
      meta: { title: f('name') },
      header: f('name'),
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          {row.original.name}
          {row.original.builtIn && (
            <StatusTag color="primary" dot={false}>
              {t('system.role.builtIn')}
            </StatusTag>
          )}
        </div>
      ),
    },
    { accessorKey: 'code', meta: { title: f('code') }, header: f('code') },
    {
      accessorKey: 'description',
      meta: { title: f('description') },
      header: f('description'),
      cell: ({ row }) => row.original.description ?? '-',
    },
    {
      id: 'permissions',
      meta: { title: f('permissions') },
      header: f('permissions'),
      cell: ({ row }) =>
        row.original.builtIn ? (
          <span className="text-muted-foreground">*</span>
        ) : (
          <div className="flex max-w-md flex-wrap gap-1">
            {row.original.permissions.map((p) => (
              <StatusTag key={p} dot={false}>
                {labels.get(p) ?? p}
              </StatusTag>
            ))}
          </div>
        ),
    },
    {
      accessorKey: 'createdAt',
      meta: { title: t('system.user.fields.createdAt') },
      header: t('system.user.fields.createdAt'),
      cell: ({ row }) => format(new Date(row.original.createdAt), 'yyyy-MM-dd HH:mm:ss'),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      meta: { width: 100, permission: SYSTEM_PERMISSIONS.roleEdit },
      cell: ({ row }) => (
        <Access
          permission={SYSTEM_PERMISSIONS.roleEdit}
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
            {!row.original.builtIn && (
              <ConfirmButton
                variant="ghost"
                size="icon-sm"
                aria-label={t('common.delete')}
                danger
                title={t('system.role.deleteConfirm', { name: row.original.name })}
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

  const editingRole = editing && editing !== 'new' ? editing : null

  return (
    <PageContainer
      title={t('system.role.title')}
      description={t('system.role.description')}
      extra={
        <Access permission={SYSTEM_PERMISSIONS.roleEdit}>
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('system.role.create')}
          </Button>
        </Access>
      }
    >
      <DataTable columns={columns} data={roles ?? EMPTY} loading={isFetching} />

      {editing === 'new' && (
        <ModalForm
          title={t('system.role.create')}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          schema={roleCreateSchema}
          fields={createFields}
          widthClassName="sm:max-w-2xl"
          defaultValues={{ code: '', name: '', description: '', permissions: [] }}
          onSubmit={(values) => create.mutateAsync(values)}
        />
      )}
      {editingRole && (
        <ModalForm
          title={t('system.role.editTitle', { name: editingRole.code })}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          schema={roleEditSchema}
          fields={editFields(editingRole.builtIn)}
          widthClassName="sm:max-w-2xl"
          defaultValues={{
            code: editingRole.code,
            name: editingRole.name,
            description: editingRole.description ?? '',
            permissions: editingRole.permissions,
            version: editingRole.version,
          }}
          onSubmit={({ code: _code, ...data }) => update.mutateAsync({ id: editingRole.id, data })}
        />
      )}
    </PageContainer>
  )
}
