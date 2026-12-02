import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@sorark/raku/ui/button'

/** 标题前的「返回一览」按钮 */
export function BackTitle({ title }: { title: string }) {
  const { t } = useTranslation()
  return (
    <span className="flex items-center gap-1">
      <Button asChild variant="ghost" size="icon-sm" className="-ml-2">
        <Link
          to="/employees"
          aria-label={t('employee.backToList')}
          title={t('employee.backToList')}
        >
          <ArrowLeftIcon />
        </Link>
      </Button>
      {title}
    </span>
  )
}
