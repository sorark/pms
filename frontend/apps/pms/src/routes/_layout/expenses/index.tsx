import { createFileRoute } from '@tanstack/react-router'
import { ExpenseList } from '@/components/expense/expense-list'
import { expenseSearchSchema, type ExpenseSearch } from '@/components/expense/search'

/** 経費精算は全員が使う（本人の分は権限不要）。参照権限があれば全員の分 */
export const Route = createFileRoute('/_layout/expenses/')({
  validateSearch: (search: Record<string, unknown>): ExpenseSearch =>
    expenseSearchSchema.parse(search),
  component: ExpensesPage,
})

function ExpensesPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ExpenseList
      mode="expense"
      search={search}
      onSearch={(patch) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })}
    />
  )
}
