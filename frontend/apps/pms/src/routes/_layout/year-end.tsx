import { createFileRoute } from '@tanstack/react-router'
import { UserRoundXIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { ApiError } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { YearEndView } from '@/components/year-end/year-end-view'

const searchSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional().catch(undefined),
})

const thisYear = () =>
  Number(
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date()).slice(0, 4),
  )

/** 自分の年末調整の申告：登录即可（社員が紐付いていない・正社員・契約社員以外のユーザーには案内を表示） */
export const Route = createFileRoute('/_layout/year-end')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  component: MyYearEndPage,
})

function MyYearEndPage() {
  const { t } = useTranslation()
  const { year = thisYear() } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <PageContainer title={t('yearEnd.title')} description={t('yearEnd.description')}>
      <YearEndView
        year={year}
        onYearChange={(y) => navigate({ search: { year: y }, replace: true })}
        notFound={(error) => (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
              <UserRoundXIcon className="size-8" />
              {error instanceof ApiError && error.status === 404
                ? t('yearEnd.notLinked')
                : error instanceof ApiError && error.status === 400
                  ? t('yearEnd.notEligible')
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
