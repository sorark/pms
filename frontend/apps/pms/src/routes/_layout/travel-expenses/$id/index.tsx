import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { ExpenseDetail } from '@/components/expense/expense-detail'

const searchSchema = z.object({
  tab: z.enum(['basic', 'history']).optional().catch(undefined),
})

/** 本人・参照権限のある人が見られる（他人の申請は后台が 403 → 見つからない表示） */
export const Route = createFileRoute('/_layout/travel-expenses/$id/')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  component: TravelExpenseDetailPage,
})

function TravelExpenseDetailPage() {
  const { id } = Route.useParams()
  const { tab } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ExpenseDetail
      id={id}
      kind="travel"
      tab={tab}
      onTabChange={(v) =>
        navigate({ search: { tab: v === 'basic' ? undefined : v }, replace: true })
      }
    />
  )
}
