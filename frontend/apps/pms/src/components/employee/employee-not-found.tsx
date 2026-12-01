import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Button } from '@sorark/raku/ui/button'

/** 社員不存在（已删除、链接错误）时的显示 */
export function EmployeeNotFound() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border py-16 text-center">
      <p className="text-muted-foreground">{t('employee.notFound')}</p>
      <Button asChild variant="outline">
        <Link to="/employees">{t('employee.backToList')}</Link>
      </Button>
    </div>
  )
}
