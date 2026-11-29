import { createFileRoute } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { format } from 'date-fns'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import {
  Access,
  ConfirmButton,
  DataTable,
  DataTableColumnHeader,
  EnumTag,
  mapToOptions,
  ModalForm,
  PageContainer,
  SearchForm,
  type DataTableColumnDef,
  type FieldConfig,
  type StatusMap,
} from '@raku/framework/pro'
import { Button } from '@raku/framework/ui/button'
import { requirePermission } from '@raku/framework/core'
import { userHooks } from '@/services/users'
import {
  USER_ROLES,
  USER_STATUSES,
  userFormSchema,
  type User,
  type UserFormValues,
  type UserRole,
  type UserStatus,
} from '@/types/user'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  role: z.enum(USER_ROLES).optional().catch(undefined),
  status: z.enum(USER_STATUSES).optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type UserSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/users/')({
  validateSearch: (search: Record<string, unknown>): UserSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('user:view'),
  component: UsersPage,
})

const ROLE_COLORS = { admin: 'primary', editor: 'warning', viewer: 'default' } as const
const STATUS_COLORS = { active: 'success', disabled: 'error' } as const

const EMPTY: User[] = []

const toSorting = (sort?: string): SortingState => {
  if (!sort) return []
  const [id, dir] = sort.split('.')
  return [{ id, desc: dir === 'desc' }]
}

function UsersPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, keyword, role, status } = search

  const { data, isFetching } = userHooks.useList({ page, pageSize, sort, keyword, role, status })
  const create = userHooks.useCreate()
  const update = userHooks.useUpdate()
  const remove = userHooks.useRemove()

  /** null = 关闭；'new' = 新建；User = 编辑 */
  const [editing, setEditing] = useState<User | 'new' | null>(null)
  const [selected, setSelected] = useState<User[]>([])

  const setSearch = (patch: Partial<UserSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  // 文案随语言变化，每次渲染计算（开销很小）
  const roleMap = Object.fromEntries(
    USER_ROLES.map((r) => [r, { label: t(`user.roles.${r}`), color: ROLE_COLORS[r] }]),
  ) as StatusMap<UserRole>
  const statusMap = Object.fromEntries(
    USER_STATUSES.map((s) => [s, { label: t(`user.statuses.${s}`), color: STATUS_COLORS[s] }]),
  ) as StatusMap<UserStatus>

  const f = (key: 'name' | 'email' | 'role' | 'status' | 'createdAt') => t(`user.fields.${key}`)

  const formFields: FieldConfig<UserFormValues>[] = [
    { name: 'name', label: f('name') },
    { name: 'email', label: f('email'), placeholder: 'name@example.com' },
    { name: 'role', label: f('role'), type: 'select', options: mapToOptions(roleMap) },
    { name: 'status', label: f('status'), type: 'radio', options: mapToOptions(statusMap) },
  ]

  const columns: DataTableColumnDef<User>[] = [
    {
      accessorKey: 'name',
      meta: { title: f('name') },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('name')} />,
    },
    { accessorKey: 'email', meta: { title: f('email') }, header: f('email'), enableSorting: false },
    {
      accessorKey: 'role',
      meta: { title: f('role') },
      header: f('role'),
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.role} map={roleMap} />,
    },
    {
      accessorKey: 'status',
      meta: { title: f('status') },
      header: f('status'),
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
    {
      accessorKey: 'createdAt',
      meta: { title: f('createdAt') },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('createdAt')} />,
      cell: ({ row }) => format(new Date(row.original.createdAt), 'yyyy-MM-dd HH:mm'),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      meta: { width: 120 },
      cell: ({ row }) => (
        <Access permission="user:edit" fallback={<span className="text-muted-foreground">-</span>}>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.edit')}
              onClick={() => setEditing(row.original)}
            >
              <PencilIcon />
            </Button>
            <ConfirmButton
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.delete')}
              danger
              title={t('user.deleteConfirm', { name: row.original.name })}
              description={t('common.irreversible')}
              onConfirm={() => remove.mutateAsync(row.original.id)}
            >
              <Trash2Icon className="text-destructive" />
            </ConfirmButton>
          </div>
        </Access>
      ),
    },
  ]

  const editingUser = editing && editing !== 'new' ? editing : null

  return (
    <PageContainer
      title={t('user.title')}
      description={t('user.description')}
      extra={
        <Access permission="user:edit">
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('user.create')}
          </Button>
        </Access>
      }
    >
      <SearchForm
        fields={[
          {
            name: 'keyword',
            label: t('user.keyword'),
            placeholder: t('user.keywordPlaceholder'),
          },
          { name: 'role', label: f('role'), type: 'select', options: mapToOptions(roleMap) },
          { name: 'status', label: f('status'), type: 'select', options: mapToOptions(statusMap) },
        ]}
        values={{ keyword, role, status }}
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
        selectable
        onSelectionChange={setSelected}
        toolbar={
          selected.length > 0 && (
            <span className="text-sm text-muted-foreground">
              {t('user.selected', { count: selected.length })}
            </span>
          )
        }
      />

      <ModalForm
        title={editingUser ? t('user.edit') : t('user.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={userFormSchema}
        fields={formFields}
        defaultValues={
          editingUser
            ? {
                name: editingUser.name,
                email: editingUser.email,
                role: editingUser.role,
                status: editingUser.status,
              }
            : { name: '', email: '', status: 'active' }
        }
        onSubmit={(values) =>
          editingUser
            ? update.mutateAsync({ id: editingUser.id, data: values })
            : create.mutateAsync(values)
        }
      />
    </PageContainer>
  )
}
