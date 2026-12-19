import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { YearEndView } from '@/components/year-end/year-end-view'
import { useYearEnd } from '@/services/year-end'

const searchSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional().catch(undefined),
})

const thisYear = () =>
  Number(
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date()).slice(0, 4),
  )

/** 社員の年末調整の申告（一覧から）：参照（payroll:view）、代理入力・確定の差し戻し（payroll:edit） */
export const Route = createFileRoute('/_layout/year-ends/$employeeId')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('payroll:view'),
  component: EmployeeYearEndPage,
})

function EmployeeYearEndPage() {
  const { t } = useTranslation()
  const { employeeId } = Route.useParams()
  const { year = thisYear() } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data } = useYearEnd(year, employeeId)
  return (
    <PageContainer
      title={data ? t('yearEnd.employeeTitle', { name: data.employeeName }) : t('yearEnd.title')}
    >
      <YearEndView
        year={year}
        employeeId={employeeId}
        onYearChange={(y) => navigate({ search: { year: y }, replace: true })}
      />
    </PageContainer>
  )
}
