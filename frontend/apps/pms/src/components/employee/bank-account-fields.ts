import { useTranslation } from 'react-i18next'
import type { FieldConfig } from '@sorark/raku/pro'
import {
  BANK_ACCOUNT_TYPES,
  toAccountHolder,
  type BankAccountFormInput,
  type BankAccountType,
} from '@/types/bank-account'

type BankFieldKey =
  | 'bank'
  | 'bankCode'
  | 'bankName'
  | 'branch'
  | 'branchCode'
  | 'branchName'
  | 'accountType'
  | 'accountNumber'
  | 'accountHolder'

/** 振込口座の項目名・種類の表示、入力欄（口座担当の登録・変更、本人の変更申請で共用） */
export function useBankAccountLabels() {
  const { t } = useTranslation()
  const f = (k: BankFieldKey) => t(`bankAccount.fields.${k}`)
  const typeLabel = (v: string) =>
    BANK_ACCOUNT_TYPES.includes(v as BankAccountType)
      ? t(`bankAccount.types.${v as BankAccountType}`)
      : v
  const fields: FieldConfig<BankAccountFormInput>[] = [
    {
      name: 'bankCode',
      label: f('bankCode'),
      placeholder: '0001',
      description: t('bankAccount.hints.bankCode'),
    },
    { name: 'bankName', label: f('bankName') },
    {
      name: 'branchCode',
      label: f('branchCode'),
      placeholder: '001',
      description: t('bankAccount.hints.branchCode'),
    },
    { name: 'branchName', label: f('branchName') },
    {
      name: 'accountType',
      label: f('accountType'),
      type: 'radio',
      options: BANK_ACCOUNT_TYPES.map((v) => ({ value: v, label: typeLabel(v) })),
    },
    {
      name: 'accountNumber',
      label: f('accountNumber'),
      placeholder: '1234567',
      description: t('bankAccount.hints.accountNumber'),
    },
    {
      name: 'accountHolder',
      label: f('accountHolder'),
      placeholder: 'ヤマダ タロウ',
      description: t('bankAccount.hints.accountHolder'),
      normalize: toAccountHolder,
      span: 2,
    },
  ]
  return { f, typeLabel, fields }
}
