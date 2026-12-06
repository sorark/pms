import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { EmployeeForm } from '@/components/employee/employee-form'
import { emptyFormValues } from '@/components/employee/form-values'
import { employeeHooks } from '@/services/employees'

const searchSchema = z.object({
  /** 初始部署：从一览按部署筛选后新建时带上 */
  deptId: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/employees/new')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('employee:edit'),
  component: EmployeeCreatePage,
})

function EmployeeCreatePage() {
  const { t } = useTranslation()
  const { deptId } = Route.useSearch()
  const navigate = Route.useNavigate()
  const create = employeeHooks.useCreate()
  return (
    <PageContainer title={t('employee.create')} back="/employees">
      <EmployeeForm
        allowCreateAccount
        defaultValues={emptyFormValues(deptId)}
        onSubmit={async (values) => {
          const created = await create.mutateAsync(values)
          // 替换历史：浏览器返回时不再回到空白的新建画面
          await navigate({
            to: '/employees/$id',
            params: { id: created.id },
            // 同时创建了账号：在详细画面接着发设置密码链接
            search: created.userId ? { passwordLink: true } : {},
            replace: true,
          })
        }}
        onCancel={() => navigate({ to: '/employees' })}
      />
    </PageContainer>
  )
}
