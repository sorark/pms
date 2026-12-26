import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { KeyRoundIcon, LinkIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { cn, requirePermission, useAccess } from '@sorark/raku/core'
import {
  Access,
  ConfirmButton,
  Descriptions,
  EnumTag,
  ModalForm,
  PageContainer,
  SectionTitle,
  UpdatedInfo,
  type DescriptionItem,
} from '@sorark/raku/pro'
import {
  ChangeHistory,
  PasswordLinkDialog,
  SYSTEM_PERMISSIONS,
  systemApi,
  useRoles,
  type ChangeLabels,
} from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardHeader } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@sorark/raku/ui/tabs'
import { AccountRoles } from '@/components/employee/account-roles'
import { EmployeeBankAccount } from '@/components/employee/employee-bank-account'
import { EmployeeCostRates } from '@/components/employee/employee-cost-rates'
import { EmployeeResidentTaxes, EmployeeSalaries } from '@/components/employee/employee-salary'
import { EmployeeNotFound } from '@/components/employee/employee-not-found'
import { useEmployeeLabels } from '@/components/employee/use-employee-labels'
import { employeeHooks, useCreateAccount } from '@/services/employees'
import { usePartnerNames } from '@/services/partners'
import {
  employeeAccountSchema,
  isInternal,
  type Employee,
  type EmployeeType,
  type Gender,
} from '@/types/employee'
import { partnerLabel } from '@/types/partner'

const TABS = ['basic', 'history'] as const

const searchSchema = z.object({
  tab: z.enum(TABS).optional().catch(undefined),
  /** 新建・编辑时同时创建了账号：打开设置密码链接对话框 */
  passwordLink: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/employees/$id/')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('employee:view'),
  component: EmployeeDetailPage,
})

function EmployeeDetailPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const { tab = 'basic', passwordLink } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: employee, isPending } = employeeHooks.useDetail(id)
  const remove = employeeHooks.useRemove()
  const can = useAccess()
  // 账号可以分配角色：需要社員编辑和用户编辑两种权限
  const canCreateAccount = can(['employee:edit', SYSTEM_PERMISSIONS.userEdit])
  const [accountOpen, setAccountOpen] = useState(false)
  // 设置密码链接（发链接需要用户编辑权限）：刚创建账号时 justCreated
  const canSendLink = can(SYSTEM_PERMISSIONS.userEdit)
  const [linking, setLinking] = useState<{ justCreated: boolean } | null>(
    passwordLink && canSendLink ? { justCreated: true } : null,
  )
  const userId = employee?.userId
  const { data: linkUser } = useQuery({
    queryKey: ['system-users', 'detail', userId],
    queryFn: () => systemApi.users.detail(userId!),
    enabled: !!linking && !!userId,
  })
  const closeLink = () => {
    setLinking(null)
    if (passwordLink)
      navigate({ search: (prev) => ({ ...prev, passwordLink: undefined }), replace: true })
  }
  const canViewHistory = can(SYSTEM_PERMISSIONS.auditView)
  // 没有查看修改历史的权限时（如分享来的链接）显示基本信息
  const activeTab = tab === 'history' && !canViewHistory ? 'basic' : tab

  if (!employee) {
    return isPending ? <Skeleton className="h-96" /> : <EmployeeNotFound />
  }
  const e = employee

  return (
    <PageContainer
      title={e.name}
      back="/employees"
      description={`${e.code} · ${e.nameKana}`}
      extra={
        <>
          {canCreateAccount && !e.userId && (
            <Button variant="outline" onClick={() => setAccountOpen(true)}>
              <KeyRoundIcon />
              {t('employee.account.create')}
            </Button>
          )}
          {canSendLink && e.userId && (
            <Button variant="outline" onClick={() => setLinking({ justCreated: false })}>
              <LinkIcon />
              {t('employee.account.passwordLink')}
            </Button>
          )}
          <Access permission="employee:edit">
            <ConfirmButton
              variant="outline"
              danger
              title={t('employee.deleteConfirm', { name: e.name })}
              onConfirm={async () => {
                await remove.mutateAsync(e)
                await navigate({ to: '/employees' })
              }}
            >
              <Trash2Icon className="text-destructive" />
              {t('common.delete')}
            </ConfirmButton>
            <Button asChild>
              <Link to="/employees/$id/edit" params={{ id }}>
                <PencilIcon />
                {t('common.edit')}
              </Link>
            </Button>
          </Access>
        </>
      }
    >
      {canViewHistory ? (
        <Tabs
          value={activeTab}
          onValueChange={(v) =>
            navigate({
              search: { tab: v === 'basic' ? undefined : (v as 'history') },
              replace: true,
            })
          }
        >
          <TabsList>
            <TabsTrigger value="basic">{t('employee.tabs.basic')}</TabsTrigger>
            <TabsTrigger value="history">{t('system.audit.history')}</TabsTrigger>
          </TabsList>
          <TabsContent value="basic" className="space-y-4">
            <Basic employee={e} />
          </TabsContent>
          <TabsContent value="history">
            <History employee={e} />
          </TabsContent>
        </Tabs>
      ) : (
        // 没有查看修改历史的权限时只有基本信息，不显示标签
        <div className="space-y-4">
          <Basic employee={e} />
        </div>
      )}

      {canCreateAccount && (
        <AccountForm
          employee={e}
          open={accountOpen}
          onOpenChange={setAccountOpen}
          onCreated={() => setLinking({ justCreated: true })}
        />
      )}
      <PasswordLinkDialog
        user={linking && linkUser ? linkUser : null}
        justCreated={linking?.justCreated}
        onClose={closeLink}
      />
    </PageContainer>
  )
}

/** 基本信息・振込口座・原価単価 */
function Basic({ employee }: { employee: Employee }) {
  return (
    <>
      <BasicInfo employee={employee} />
      {/* 振込口座：敏感な情報のため employee:bank の人だけ。正社員・契約社員だけ（BP・個人事業主は取引先の口座） */}
      {isInternal(employee.type) && (
        <Access permission="employee:bank">
          <EmployeeBankAccount employee={employee} />
        </Access>
      )}
      {/* 原価単価：プロジェクトの労務費に使う。正社員・契約社員だけ（BP・個人事業主の原価は発注で計上） */}
      {isInternal(employee.type) && (
        <Access permission="employee:cost">
          <EmployeeCostRates employee={employee} />
        </Access>
      )}
      {/* 給与マスタ・住民税：payroll:view の人だけ。正社員・契約社員だけ */}
      {isInternal(employee.type) && (
        <Access permission="payroll:view">
          <EmployeeSalaries employee={employee} />
          <EmployeeResidentTaxes employee={employee} />
        </Access>
      )}
    </>
  )
}

/** 基本信息：与表单相同的分组，每组一张卡片 */
function BasicInfo({ employee: e }: { employee: Employee }) {
  const { t } = useTranslation()
  const { f, typeMap, statusMap, genderLabel, deptName, positionName } = useEmployeeLabels()
  const sections: { title: string; items: DescriptionItem[]; span?: 2 }[] = [
    {
      title: t('employee.sections.basic'),
      items: [
        { label: f.code, value: e.code },
        { label: f.type, value: <EnumTag value={e.type} map={typeMap} /> },
        { label: f.name, value: e.name },
        { label: f.nameKana, value: e.nameKana },
        { label: f.nameRomaji, value: e.nameRomaji ?? '-' },
        { label: f.gender, value: genderLabel(e.gender) },
        { label: f.birthDate, value: e.birthDate ?? '-' },
      ],
    },
    {
      title: t('employee.sections.affiliation'),
      items: [
        { label: f.dept, value: deptName(e.deptId) ?? '-' },
        { label: f.position, value: positionName(e.positionId) ?? '-' },
        {
          label: f.company,
          value: (
            <PartnerLink
              id={e.partnerId}
              name={e.partnerName && partnerLabel({ code: e.partnerCode, name: e.partnerName })}
            />
          ),
        },
        { label: f.status, value: <EnumTag value={e.status} map={statusMap} /> },
        { label: f.hireDate, value: e.hireDate },
        { label: f.retireDate, value: e.retireDate ?? '-' },
      ],
    },
    {
      title: t('employee.sections.contact'),
      items: [
        { label: f.email, value: e.email ?? '-' },
        { label: f.phone, value: e.phone ?? '-' },
        { label: f.postalCode, value: e.postalCode ?? '-' },
        { label: f.address, value: e.address ?? '-', span: 2 },
        { label: f.nearestStation, value: e.nearestStation ?? '-' },
      ],
    },
    {
      title: t('employee.sections.account'),
      items: [{ label: f.user, value: e.username ?? '-' }],
    },
    {
      title: t('employee.sections.other'),
      span: 2,
      items: [
        {
          label: f.note,
          value: <span className="whitespace-pre-wrap">{e.note ?? '-'}</span>,
          span: 2,
        },
        {
          label: t('common.lastUpdated'),
          value: <UpdatedInfo at={e.updatedAt} by={e.updatedByName} />,
        },
      ],
    },
  ]

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {sections.map((s) => (
        <Card key={s.title} className={cn('gap-4', s.span === 2 && 'lg:col-span-2')}>
          <CardHeader>
            <SectionTitle as="h2" className="text-base">
              {s.title}
            </SectionTitle>
          </CardHeader>
          <CardContent>
            <Descriptions items={s.items} columns={s.span === 2 ? 3 : 2} />
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

/** 所属会社：取引先を参照できる人には詳細へのリンク */
function PartnerLink({ id, name }: { id?: string | null; name?: string | null }) {
  const can = useAccess()
  if (!id || !name) return '-'
  if (!can('partner:view')) return name
  return (
    <Link to="/partners/$id" params={{ id }} className="text-primary hover:underline">
      {name}
    </Link>
  )
}

/** 修改历史：字段名、枚举值、部署 / 役職名显示为当前语言 */
function History({ employee }: { employee: Employee }) {
  const { f, typeMap, genderLabel, deptName, positionName } = useEmployeeLabels()
  const partnerNames = usePartnerNames(employee.partnerId)
  const labels: ChangeLabels = {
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
      // company：取引先への紐付け前（文字列）の履歴
      company: f.company,
      partnerId: f.company,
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
      if (field === 'deptId') return deptName(value)
      if (field === 'positionId') return positionName(value)
      if (field === 'partnerId') return partnerNames.get(value)
      return undefined
    },
  }
  return (
    <Card>
      <CardContent>
        <ChangeHistory entityType="employee" entityId={employee.id} labels={labels} />
      </CardContent>
    </Card>
  )
}

/** 创建登录账号：姓名、邮箱、电话取自社員 */
function AccountForm({
  employee: e,
  open,
  onOpenChange,
  onCreated,
}: {
  employee: Employee
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 创建后：接着发设置密码链接 */
  onCreated: () => void
}) {
  const { t } = useTranslation()
  const createAccount = useCreateAccount()
  const { data: roles = [] } = useRoles()
  return (
    <ModalForm
      title={t('employee.account.title', { name: e.name })}
      description={t('employee.account.description')}
      open={open}
      onOpenChange={onOpenChange}
      schema={employeeAccountSchema}
      fields={[
        { name: 'username', label: t('employee.account.username') },
        {
          name: 'roleIds',
          label: t('employee.account.roles'),
          render: (field) => (
            <AccountRoles
              roles={roles}
              value={(field.value as string[]) ?? []}
              onChange={(v) => field.onChange(v)}
              target={{ deptId: e.deptId, positionId: e.positionId, employeeType: e.type }}
            />
          ),
        },
      ]}
      defaultValues={{
        // 默认用公司邮箱的 @ 前部分，没有时用社員コード
        username: e.email?.split('@')[0] ?? e.code.toLowerCase(),
        roleIds: [],
        version: e.version,
      }}
      onSubmit={async (data) => {
        await createAccount.mutateAsync({ id: e.id, data })
        onCreated()
      }}
    />
  )
}
