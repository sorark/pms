import { BanIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ModalForm } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { useInvoiceActions } from '@/services/invoices'
import { invoiceCancelSchema, type Invoice } from '@/types/invoice'

/** 確定した請求書の取消：理由を入力（営業担当に通知される） */
export function CancelInvoice({ invoice }: { invoice: Invoice }) {
  const { t } = useTranslation()
  const { cancel } = useInvoiceActions()
  return (
    <ModalForm
      title={`${t('invoice.cancel')}：${invoice.number ?? invoice.title}`}
      description={t('invoice.cancelDescription')}
      trigger={
        <Button variant="outline">
          <BanIcon className="text-destructive" />
          {t('invoice.cancel')}
        </Button>
      }
      schema={invoiceCancelSchema}
      fields={[{ name: 'reason', label: t('invoice.fields.cancelReason'), type: 'textarea' }]}
      defaultValues={{ version: invoice.version, reason: '' }}
      submitText={t('invoice.cancel')}
      onSubmit={(values) => cancel.mutateAsync({ id: invoice.id, ...values })}
    />
  )
}
