import { createFileRoute } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { HistoryIcon, KeyRoundIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission, useAccess } from '@sorark/raku/core'
import {
  Access,
  ConfirmButton,
  DataTable,
  DataTableColumnHeader,
  Descriptions,
  DrawerForm,
  EnumTag,
  ModalForm,
  mapToOptions,
  PageContainer,
  SearchForm,
  UpdatedInfo,
  type DataTableColumnDef,
  type FieldConfig,
  type StatusMap,
} from '@sorark/raku/pro'
import {
  CheckboxList,
  SYSTEM_PERMISSIONS,
  usePasswordPolicy,
  useRoles,
  userRemoteOptions,
  type ChangeLabels,
} from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@sorark/raku/ui/sheet'
import { HistoryDialog } from '@/components/history-dialog'
import { employeeHooks, useCreateAccount } from '@/services/employees'
import { useDepts, usePositions } from '@/services/organization'
import { deptOptions } from '@/types/dept'
import {
  EMPLOYEE_STATUSES,
  EMPLOYEE_TYPES,
  GENDERS,
  employeeAccountSchema,
  employeeFormSchema,
  type Employee,
  type EmployeeFormInput,
  type EmployeeStatus,
  type EmployeeType,
  type Gender,
} from '@/types/employee'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  type: z.enum(EMPLOYEE_TYPES).optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  positionId: z.string().optional().catch(undefined),
  status: z.enum(EMPLOYEE_STATUSES).optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type EmployeeSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/employees/')({
  validateSearch: (search: Record<string, unknown>): EmployeeSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('employee:view'),
  component: EmployeesPage,
})

const TYPE_COLORS = {
  regular: 'primary',
  contract: 'default',
  freelance: 'warning',
  partner: 'warning',
} as const
const STATUS_COLORS = { active: 'success', retired: 'default' } as const
const EMPTY: Employee[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'code.asc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

function useFieldLabels() {
  const { t } = useTranslation()
  const keys = [
    'code',
    'type',
    'name',
    'nameKana',
    'nameRomaji',
    'gender',
    'birthDate',
    'dept',
    'position',
    'company',
    'hireDate',
    'retireDate',
    'status',
    'email',
    'phone',
    'postalCode',
    'address',
    'nearestStation',
    'user',
    'note',
  ] as const
  return Object.fromEntries(keys.map((k) => [k, t(`employee.fields.${k}`)])) as Record<
    (typeof keys)[number],
    string
  >
}

function EmployeesPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, keyword, type, deptId, positionId, status } = search

  const { data, isFetching } = employeeHooks.useList({
    page,
    pageSize,
    sort,
    keyword,
    type,
    deptId,
    positionId,
    status,
  })
  const { data: depts = [] } = useDepts()
  const { data: positions = [] } = usePositions()
  const create = employeeHooks.useCreate()
  const update = employeeHooks.useUpdate()
  const remove = employeeHooks.useRemove()

  /** null = 关闭；'new' = 新建；Employee = 编辑 */
  const [editing, setEditing] = useState<Employee | 'new' | null>(null)
  const [viewing, setViewing] = useState<Employee | null>(null)
  /** 创建登录账号的对象 */
  const [accountFor, setAccountFor] = useState<Employee | null>(null)
  const createAccount = useCreateAccount()
  // 账号可以分配角色：需要社員编辑和用户编辑两种权限
  const can = useAccess()
  const canCreateAccount = can(['employee:edit', SYSTEM_PERMISSIONS.userEdit])
  const { data: roles = [] } = useRoles({ enabled: canCreateAccount })
  usePasswordPolicy()
  const [historyOf, setHistoryOf] = useState<Employee | null>(null)

  const setSearch = (patch: Partial<EmployeeSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const f = useFieldLabels()
  const typeMap = Object.fromEntries(
    EMPLOYEE_TYPES.map((k) => [k, { label: t(`employee.types.${k}`), color: TYPE_COLORS[k] }]),
  ) as StatusMap<EmployeeType>
  const statusMap = Object.fromEntries(
    EMPLOYEE_STATUSES.map((k) => [
      k,
      { label: t(`employee.statuses.${k}`), color: STATUS_COLORS[k] },
    ]),
  ) as StatusMap<EmployeeStatus>
  const genderLabel = (g?: Gender | null) => (g ? t(`employee.genders.${g}`) : '-')
  const deptName = new Map(depts.map((d) => [d.id, d.name]))
  const positionName = new Map(positions.map((p) => [p.id, p.name]))
  const positionOptions = positions.map((p) => ({ value: p.id, code: p.code, label: p.name }))

  const formFields: FieldConfig<EmployeeFormInput>[] = [
    { name: 'code', label: f.code, placeholder: 'E0001' },
    { name: 'type', label: f.type, type: 'select', options: mapToOptions(typeMap) },
    { name: 'name', label: f.name, placeholder: '山田 太郎' },
    {
      name: 'nameKana',
      label: f.nameKana,
      placeholder: 'ヤマダ タロウ',
      description: t('employee.hints.nameKana'),
    },
    { name: 'nameRomaji', label: f.nameRomaji, placeholder: 'Taro Yamada' },
    {
      name: 'gender',
      label: f.gender,
      type: 'select',
      emptyLabel: '-',
      options: GENDERS.map((g) => ({ value: g, label: genderLabel(g) })),
    },
    { name: 'birthDate', label: f.birthDate, type: 'date' },
    {
      name: 'deptId',
      label: f.dept,
      type: 'combobox',
      emptyLabel: '-',
      options: deptOptions(depts),
    },
    {
      name: 'positionId',
      label: f.position,
      type: 'select',
      emptyLabel: '-',
      options: positionOptions,
    },
    {
      name: 'company',
      label: f.company,
      description: t('employee.hints.company'),
      // 正社員・契約社員は自社所属なので入力しない
      hidden: (v) => v.type === 'regular' || v.type === 'contract',
    },
    { name: 'hireDate', label: f.hireDate, type: 'date' },
    {
      name: 'retireDate',
      label: f.retireDate,
      type: 'date',
      description: t('employee.hints.retireDate'),
    },
    { name: 'email', label: f.email, placeholder: 'name@example.com' },
    { name: 'phone', label: f.phone, placeholder: '090-1234-5678' },
    { name: 'postalCode', label: f.postalCode, placeholder: '123-4567' },
    { name: 'nearestStation', label: f.nearestStation },
    { name: 'address', label: f.address, span: 2 },
    {
      name: 'userId',
      label: f.user,
      type: 'combobox',
      emptyLabel: '-',
      remote: userRemoteOptions,
    },
    { name: 'note', label: f.note, type: 'textarea', span: 2 },
  ]

  const columns: DataTableColumnDef<Employee>[] = [
    {
      accessorKey: 'code',
      meta: { title: f.code, width: 110 },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.code} />,
    },
    {
      accessorKey: 'name',
      meta: { title: f.name, mobile: 'title' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.name} />,
      cell: ({ row }) => (
        <button
          type="button"
          className="text-left hover:underline"
          onClick={() => setViewing(row.original)}
        >
          <span className="font-medium">{row.original.name}</span>
          <span className="block text-xs text-muted-foreground">{row.original.nameKana}</span>
        </button>
      ),
    },
    {
      accessorKey: 'type',
      meta: { title: f.type },
      header: f.type,
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.type} map={typeMap} />,
    },
    {
      id: 'dept',
      meta: { title: f.dept },
      header: f.dept,
      cell: ({ row }) => (row.original.deptId ? deptName.get(row.original.deptId) : null) ?? '-',
    },
    {
      id: 'position',
      meta: { title: f.position, mobile: 'hidden' },
      header: f.position,
      cell: ({ row }) =>
        (row.original.positionId ? positionName.get(row.original.positionId) : null) ?? '-',
    },
    {
      accessorKey: 'hireDate',
      meta: { title: f.hireDate, mobile: 'hidden' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.hireDate} />,
    },
    {
      accessorKey: 'status',
      meta: { title: f.status },
      header: f.status,
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
    {
      accessorKey: 'username',
      meta: { title: f.user, mobile: 'hidden' },
      header: f.user,
      enableSorting: false,
      cell: ({ row }) => row.original.username ?? '-',
    },
    {
      accessorKey: 'updatedAt',
      meta: { title: t('common.lastUpdated'), mobile: 'hidden' },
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
      meta: {
        width: 180,
        mobile: 'actions',
        permission: [SYSTEM_PERMISSIONS.auditView, 'employee:edit'],
      },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Access permission={SYSTEM_PERMISSIONS.auditView}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('system.audit.history')}
              onClick={() => setHistoryOf(row.original)}
            >
              <HistoryIcon />
            </Button>
          </Access>
          {canCreateAccount && !row.original.userId && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('employee.account.create')}
              title={t('employee.account.create')}
              onClick={() => setAccountFor(row.original)}
            >
              <KeyRoundIcon />
            </Button>
          )}
          <Access permission="employee:edit">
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
              title={t('employee.deleteConfirm', { name: row.original.name })}
              onConfirm={() => remove.mutateAsync(row.original)}
            >
              <Trash2Icon className="text-destructive" />
            </ConfirmButton>
          </Access>
        </div>
      ),
    },
  ]

  /** 修改历史中的字段名、枚举值、部署 / 役職名显示为当前语言 */
  const historyLabels: ChangeLabels = {
    fields: {
      code: f.code,
      type: f.type,
      name: f.name,
      nameKana: f.nameKana,
      nameRomaji: f.nameRomaji,
      gender: f.gender,
      birthDate: f.birthDate,
      deptId: f.dept,
      positionId: f.position,
      company: f.company,
      hireDate: f.hireDate,
      retireDate: f.retireDate,
      email: f.email,
      phone: f.phone,
      postalCode: f.postalCode,
      address: f.address,
      nearestStation: f.nearestStation,
      userId: f.user,
      note: f.note,
    },
    value: (field, value) => {
      if (typeof value !== 'string') return undefined
      const v = value.toLowerCase()
      if (field === 'type') return typeMap[v as EmployeeType]?.label as string | undefined
      if (field === 'gender') return genderLabel(v as Gender)
      if (field === 'deptId') return deptName.get(value)
      if (field === 'positionId') return positionName.get(value)
      return undefined
    },
  }

  const editingEmployee = editing && editing !== 'new' ? editing : null
  const e = viewing

  return (
    <PageContainer
      title={t('employee.title')}
      description={t('employee.description')}
      extra={
        <Access permission="employee:edit">
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('employee.create')}
          </Button>
        </Access>
      }
    >
      <SearchForm
        fields={[
          {
            name: 'keyword',
            label: t('employee.keyword'),
            placeholder: t('employee.keywordPlaceholder'),
          },
          { name: 'type', label: f.type, type: 'select', options: mapToOptions(typeMap) },
          { name: 'deptId', label: f.dept, type: 'combobox', options: deptOptions(depts) },
          { name: 'positionId', label: f.position, type: 'select', options: positionOptions },
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(statusMap) },
        ]}
        values={{ keyword, type, deptId, positionId, status }}
        onSearch={(v) => setSearch({ ...(v as Partial<EmployeeSearch>), page: undefined })}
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

      <DrawerForm
        title={
          editingEmployee
            ? t('employee.edit', { name: editingEmployee.name })
            : t('employee.create')
        }
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        widthClassName="sm:max-w-2xl"
        columns={2}
        schema={employeeFormSchema}
        fields={formFields}
        defaultValues={
          editingEmployee
            ? {
                code: editingEmployee.code,
                type: editingEmployee.type,
                name: editingEmployee.name,
                nameKana: editingEmployee.nameKana,
                nameRomaji: editingEmployee.nameRomaji ?? '',
                gender: editingEmployee.gender ?? '',
                birthDate: editingEmployee.birthDate ?? '',
                deptId: editingEmployee.deptId ?? '',
                positionId: editingEmployee.positionId ?? '',
                company: editingEmployee.company ?? '',
                hireDate: editingEmployee.hireDate,
                retireDate: editingEmployee.retireDate ?? '',
                email: editingEmployee.email ?? '',
                phone: editingEmployee.phone ?? '',
                postalCode: editingEmployee.postalCode ?? '',
                address: editingEmployee.address ?? '',
                nearestStation: editingEmployee.nearestStation ?? '',
                userId: editingEmployee.userId ?? '',
                note: editingEmployee.note ?? '',
                version: editingEmployee.version,
              }
            : {
                code: '',
                type: 'regular',
                name: '',
                nameKana: '',
                nameRomaji: '',
                gender: '',
                birthDate: '',
                deptId: deptId ?? '',
                positionId: '',
                company: '',
                hireDate: '',
                retireDate: '',
                email: '',
                phone: '',
                postalCode: '',
                address: '',
                nearestStation: '',
                userId: '',
                note: '',
              }
        }
        onSubmit={(values) =>
          editingEmployee
            ? update.mutateAsync({ id: editingEmployee.id, data: values })
            : create.mutateAsync(values)
        }
      />

      {/* 详细（只读）：没有编辑权限的用户也可以查看 */}
      <Sheet open={viewing !== null} onOpenChange={(o) => !o && setViewing(null)}>
        <SheetContent className="max-md:w-full sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{e?.name}</SheetTitle>
            <SheetDescription>
              {e?.code} {e?.nameKana}
            </SheetDescription>
          </SheetHeader>
          {e && (
            <div className="overflow-y-auto px-4 pb-4">
              <Descriptions
                items={[
                  { label: f.type, value: <EnumTag value={e.type} map={typeMap} /> },
                  { label: f.status, value: <EnumTag value={e.status} map={statusMap} /> },
                  { label: f.nameRomaji, value: e.nameRomaji ?? '-' },
                  { label: f.gender, value: genderLabel(e.gender) },
                  { label: f.birthDate, value: e.birthDate ?? '-' },
                  { label: f.dept, value: (e.deptId && deptName.get(e.deptId)) || '-' },
                  {
                    label: f.position,
                    value: (e.positionId && positionName.get(e.positionId)) || '-',
                  },
                  { label: f.company, value: e.company ?? '-' },
                  { label: f.hireDate, value: e.hireDate },
                  { label: f.retireDate, value: e.retireDate ?? '-' },
                  { label: f.email, value: e.email ?? '-' },
                  { label: f.phone, value: e.phone ?? '-' },
                  { label: f.postalCode, value: e.postalCode ?? '-' },
                  { label: f.nearestStation, value: e.nearestStation ?? '-' },
                  { label: f.address, value: e.address ?? '-', span: 2 },
                  {
                    label: f.user,
                    value:
                      e.username ??
                      (canCreateAccount ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setViewing(null)
                            setAccountFor(e)
                          }}
                        >
                          <KeyRoundIcon />
                          {t('employee.account.create')}
                        </Button>
                      ) : (
                        '-'
                      )),
                  },
                  {
                    label: t('common.lastUpdated'),
                    value: <UpdatedInfo at={e.updatedAt} by={e.updatedByName} />,
                  },
                  {
                    label: f.note,
                    value: <span className="whitespace-pre-wrap">{e.note ?? '-'}</span>,
                    span: 2,
                  },
                ]}
              />
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* 创建登录账号：姓名、邮箱、电话取自社員 */}
      <ModalForm
        title={t('employee.account.title', { name: accountFor?.name ?? '' })}
        description={t('employee.account.description')}
        open={accountFor !== null}
        onOpenChange={(o) => !o && setAccountFor(null)}
        schema={employeeAccountSchema}
        fields={[
          { name: 'username', label: t('employee.account.username') },
          { name: 'password', label: t('employee.account.password'), type: 'password' },
          {
            name: 'roleIds',
            label: t('employee.account.roles'),
            render: (field) => (
              <CheckboxList
                options={roles.map((r) => ({ value: r.id, label: r.name }))}
                value={(field.value as string[]) ?? []}
                onChange={(v) => field.onChange(v)}
              />
            ),
          },
        ]}
        defaultValues={{
          // 默认用公司邮箱的 @ 前部分，没有时用社員コード
          username: accountFor?.email?.split('@')[0] ?? accountFor?.code.toLowerCase() ?? '',
          password: '',
          roleIds: [],
          version: accountFor?.version ?? 0,
        }}
        onSubmit={(data) => createAccount.mutateAsync({ id: accountFor!.id, data })}
      />

      <HistoryDialog
        entityType="employee"
        target={historyOf}
        labels={historyLabels}
        onClose={() => setHistoryOf(null)}
      />
    </PageContainer>
  )
}
