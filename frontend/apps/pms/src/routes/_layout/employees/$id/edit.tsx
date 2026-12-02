import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { BackTitle } from '@/components/employee/back-title'
import { EmployeeForm } from '@/components/employee/employee-form'
import { toFormValues } from '@/components/employee/form-values'
import { EmployeeNotFound } from '@/components/employee/employee-not-found'
import { employeeHooks } from '@/services/employees'

export const Route = createFileRoute('/_layout/employees/$id/edit')({
  beforeLoad: requirePermission('employee:edit'),
  component: EmployeeEditPage,
})

function EmployeeEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: employee, isPending } = employeeHooks.useDetail(id)
  const update = employeeHooks.useUpdate()
  const toDetail = () => navigate({ to: '/employees/$id', params: { id } })

  if (!employee) {
    return isPending ? <Skeleton className="h-96 max-w-4xl" /> : <EmployeeNotFound />
  }
  return (
    <PageContainer title={<BackTitle title={t('employee.edit', { name: employee.name })} />}>
      {/* 已被他人修改（409）时框架刷新数据，表单随之重置为最新内容 */}
      <EmployeeForm
        allowCreateAccount={!employee.userId}
        defaultValues={toFormValues(employee)}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await toDetail()
        }}
        onCancel={toDetail}
      />
    </PageContainer>
  )
}
