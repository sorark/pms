import { useTranslation } from 'react-i18next'
import { RouteTabs } from '@sorark/raku/pro'

/** 入金・売掛金：売掛金（残高）と入金（消込の記録）を 1 つのメニュー項目にまとめた页签 */
export function ReceivableTabs() {
  const { t } = useTranslation()
  return (
    <RouteTabs
      items={[
        { to: '/receivables', label: t('menu.receivables') },
        { to: '/payments', label: t('menu.payments') },
      ]}
    />
  )
}

/** 支払・買掛金：買掛金（残高・支払予定）と支払（消込の記録）を 1 つのメニュー項目にまとめた页签 */
export function PayableTabs() {
  const { t } = useTranslation()
  return (
    <RouteTabs
      items={[
        { to: '/payables', label: t('menu.payables') },
        { to: '/supplier-payments', label: t('menu.supplierPayments') },
      ]}
    />
  )
}
