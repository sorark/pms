import { useTranslation } from 'react-i18next'
import { BankAccountCard } from '@/components/bank-account/bank-account-card'
import { useBankAccount, useRemoveBankAccount, useSaveBankAccount } from '@/services/bank-account'
import type { Employee } from '@/types/employee'

/**
 * 社員の振込口座（権限 employee:bank の人だけに表示）。登録・変更・削除すると本人に通知される。
 * 社員の詳細接口には含まれないので、ここで別に取得する
 */
export function EmployeeBankAccount({ employee }: { employee: Employee }) {
  const { t } = useTranslation()
  const { data: account, isPending } = useBankAccount(employee.id)
  const save = useSaveBankAccount(employee.id)
  const remove = useRemoveBankAccount(employee.id)
  return (
    <BankAccountCard
      ownerName={employee.name}
      // 名義は社員のカナを初期値に
      defaultHolder={employee.nameKana}
      description={t('bankAccount.description')}
      historyEntityType="employeeBankAccount"
      account={account}
      isPending={isPending}
      onSave={(values) => save.mutateAsync(values)}
      onRemove={(version) => remove.mutateAsync(version)}
    />
  )
}
