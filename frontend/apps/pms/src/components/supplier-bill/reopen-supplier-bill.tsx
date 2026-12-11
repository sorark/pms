import { Undo2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ModalForm } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { useSupplierBillActions } from '@/services/supplier-bills'
import { supplierBillReopenSchema, type SupplierBill } from '@/types/supplier-bill'

/** 確定した仕入を下書きに戻す（経理）：理由を入力（登録した人に通知される） */
export function ReopenSupplierBill({ bill }: { bill: SupplierBill }) {
  const { t } = useTranslation()
  const { reopen } = useSupplierBillActions()
  return (
    <ModalForm
      title={`${t('supplierBill.reopen')}：${bill.number}`}
      description={t('supplierBill.reopenDescription')}
      trigger={
        <Button variant="outline">
          <Undo2Icon />
          {t('supplierBill.reopen')}
        </Button>
      }
      schema={supplierBillReopenSchema}
      fields={[{ name: 'reason', label: t('supplierBill.fields.reopenReason'), type: 'textarea' }]}
      defaultValues={{ version: bill.version, reason: '' }}
      submitText={t('supplierBill.reopen')}
      onSubmit={(values) => reopen.mutateAsync({ id: bill.id, ...values })}
    />
  )
}
