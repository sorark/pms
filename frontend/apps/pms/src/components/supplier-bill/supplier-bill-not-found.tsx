import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Button } from '@sorark/raku/ui/button'

/** 仕入不存在（已删除、链接错误）时的显示 */
export function SupplierBillNotFound() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border py-16 text-center">
      <p className="text-muted-foreground">{t('supplierBill.notFound')}</p>
      <Button asChild variant="outline">
        <Link to="/supplier-bills">{t('supplierBill.backToList')}</Link>
      </Button>
    </div>
  )
}
