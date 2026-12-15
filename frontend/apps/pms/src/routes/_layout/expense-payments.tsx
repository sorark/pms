import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@sorark/raku/core'
import { ExpenseList } from '@/components/expense/expense-list'
import { expenseSearchSchema, type ExpenseSearch } from '@/components/expense/search'

/** 精算の支払（経理）：確認済みの経費・旅費交通費を支払登録し、全銀データは申請者ごとに合計 */
export const Route = createFileRoute('/_layout/expense-payments')({
  validateSearch: (search: Record<string, unknown>): ExpenseSearch =>
    expenseSearchSchema.parse(search),
  beforeLoad: requirePermission('expense:pay'),
  component: ExpensePaymentsPage,
})

function ExpensePaymentsPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ExpenseList
      mode="payment"
      search={search}
      onSearch={(patch) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })}
    />
  )
}
