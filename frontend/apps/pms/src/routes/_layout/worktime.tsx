import { createFileRoute } from '@tanstack/react-router'
import { UserRoundXIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { ApiError } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { currentMonth } from '@/components/invoice/form-values'
import { WorkMonthView } from '@/components/worktime/work-month-view'
import { MONTH_PATTERN } from '@/types/invoice'

const searchSchema = z.object({
  month: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
})

/** 自分の作業時間：登录即可（BP・個人事業主を含む、社員が紐付いていないユーザーには案内を表示） */
export const Route = createFileRoute('/_layout/worktime')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  component: MyWorktimePage,
})

function MyWorktimePage() {
  const { t } = useTranslation()
  const { month = currentMonth() } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <PageContainer title={t('worktime.title')} description={t('worktime.description')}>
      <WorkMonthView
        month={month}
        onMonthChange={(m) => navigate({ search: { month: m }, replace: true })}
        notFound={(error) => (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
              <UserRoundXIcon className="size-8" />
              {error instanceof ApiError && error.status === 404
                ? t('worktime.notLinked')
                : error instanceof Error
                  ? error.message
                  : null}
            </CardContent>
          </Card>
        )}
      />
    </PageContainer>
  )
}
