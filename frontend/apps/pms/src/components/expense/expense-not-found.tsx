import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Button } from '@sorark/raku/ui/button'
import type { ExpenseKind } from '@/types/expense'
import { EXPENSE_PATHS } from './paths'

/** 経費精算・旅費交通費精算不存在（已删除、链接错误、他人の申請）时的显示 */
export function ExpenseNotFound({ kind = 'expense' }: { kind?: ExpenseKind }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border py-16 text-center">
      <p className="text-muted-foreground">
        {t(kind === 'travel' ? 'travel.notFound' : 'expense.notFound')}
      </p>
      <Button asChild variant="outline">
        <Link to={EXPENSE_PATHS[kind].list}>{t('expense.backToList')}</Link>
      </Button>
    </div>
  )
}
