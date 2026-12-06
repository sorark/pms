import { useTranslation } from 'react-i18next'
import { OptionLabel, type FieldConfig } from '@sorark/raku/pro'
import {
  BANK_ACCOUNT_TYPES,
  toAccountHolder,
  type BankAccountFormInput,
  type BankAccountType,
} from '@/types/bank-account'
import { BankSelect, BranchSelect } from './bank-select'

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
    // 金融機関・支店はマスタから選ぶ。名称（bankName / branchName）は選んだときに設定される
    {
      name: 'bankCode',
      label: f('bank'),
      required: true,
      description: t('bankAccount.hints.bankCode'),
      render: (field) => <BankSelect field={field} />,
      preview: (_, v) => <OptionLabel code={v.bankCode} label={v.bankName} />,
    },
    {
      name: 'branchCode',
      label: f('branch'),
      required: true,
      description: t('bankAccount.hints.branchCode'),
      render: (field) => <BranchSelect field={field} />,
      preview: (_, v) => <OptionLabel code={v.branchCode} label={v.branchName} />,
    },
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
