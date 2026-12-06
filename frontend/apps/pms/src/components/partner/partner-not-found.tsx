import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Button } from '@sorark/raku/ui/button'

/** 取引先不存在（已删除、链接错误）时的显示 */
export function PartnerNotFound() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border py-16 text-center">
      <p className="text-muted-foreground">{t('partner.notFound')}</p>
      <Button asChild variant="outline">
        <Link to="/partners">{t('partner.backToList')}</Link>
      </Button>
    </div>
  )
}
