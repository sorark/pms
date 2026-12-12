import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { currentMonth } from '@/components/invoice/form-values'
import { WorkMonthView } from '@/components/worktime/work-month-view'
import { useWorkMonth } from '@/services/worktime'
import { MONTH_PATTERN } from '@/types/invoice'

const searchSchema = z.object({
  month: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
})

/** 社員の作業時間（一覧から）：参照（worktime:view）、代理入力（worktime:edit）、承認済みの差し戻し（worktime:approve） */
export const Route = createFileRoute('/_layout/worktimes/$employeeId')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('worktime:view'),
  component: EmployeeWorktimePage,
})

function EmployeeWorktimePage() {
  const { t } = useTranslation()
  const { employeeId } = Route.useParams()
  const { month = currentMonth() } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data } = useWorkMonth(month, employeeId)
  return (
    <PageContainer
      title={data ? t('worktime.employeeTitle', { name: data.employeeName }) : t('worktime.title')}
    >
      <WorkMonthView
        month={month}
        employeeId={employeeId}
        onMonthChange={(m) => navigate({ search: { month: m }, replace: true })}
      />
    </PageContainer>
  )
}
