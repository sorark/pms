import { useTranslation } from 'react-i18next'
import { BankAccountCard } from '@/components/bank-account/bank-account-card'
import {
  usePartnerBankAccount,
  useRemovePartnerBankAccount,
  useSavePartnerBankAccount,
} from '@/services/bank-account'
import type { Partner } from '@/types/partner'

/**
 * 取引先の振込口座（支払先。権限 partner:bank の人だけに表示）。協力会社のみ登録でき、
 * 登録・変更・削除すると他の口座担当に通知される
 */
export function PartnerBankAccount({ partner }: { partner: Partner }) {
  const { t } = useTranslation()
  const { data: account, isPending } = usePartnerBankAccount(partner.id)
  const save = useSavePartnerBankAccount(partner.id)
  const remove = useRemovePartnerBankAccount(partner.id)
  return (
    <BankAccountCard
      ownerName={partner.name}
      defaultHolder={partner.nameKana}
      description={t('partner.bankAccount.description')}
      historyEntityType="partnerBankAccount"
      account={account}
      isPending={isPending}
      onSave={(values) => save.mutateAsync(values)}
      onRemove={(version) => remove.mutateAsync(version)}
      registerDisabled={
        partner.supplier ? undefined : <span>{t('partner.bankAccount.supplierOnly')}</span>
      }
      testId="partner-bank-account"
    />
  )
}
