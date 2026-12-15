import { createFileRoute } from '@tanstack/react-router'
import { ExpenseList } from '@/components/expense/expense-list'
import { expenseSearchSchema, type ExpenseSearch } from '@/components/expense/search'

/** 旅費交通費精算（1 人 1 か月 1 件）。本人の分は権限不要、参照権限があれば全員の分 */
export const Route = createFileRoute('/_layout/travel-expenses/')({
  validateSearch: (search: Record<string, unknown>): ExpenseSearch =>
    expenseSearchSchema.parse(search),
  component: TravelExpensesPage,
})

function TravelExpensesPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ExpenseList
      mode="travel"
      search={search}
      onSearch={(patch) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })}
    />
  )
}
