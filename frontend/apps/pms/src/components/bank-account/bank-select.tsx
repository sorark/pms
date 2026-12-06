import { useMemo, useState } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { OptionCombobox } from '@sorark/raku/pro'
import { bankRemoteOptions, branchRemoteOptions } from '@/services/banks'

/** 口座フォーム（登録・変更、本人の変更申請）に共通の項目 */
type BankForm = { bankCode: string; bankName: string; branchCode: string; branchName: string }

/** SchemaForm の render に渡される値（FormControl が付ける id / aria-* もそのまま受け取る） */
interface Props {
  field: {
    value: unknown
    onChange: (value: string) => void
    onBlur: () => void
    disabled?: boolean
  }
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

/** 選んだときに名称も設定する（name: bankName / branchName）。値が変わらない場合は何もしない */
function useSelect(field: Props['field'], nameField: 'bankName' | 'branchName') {
  const form = useFormContext<BankForm>()
  // 検索結果の名称（コード → 名称）
  const [names] = useState(() => new Map<string, string>())
  const onChange = (value?: string) => {
    const code = value ?? ''
    if (code === field.value) return
    field.onChange(code)
    form.setValue(nameField, names.get(code) ?? '', { shouldDirty: true })
    // 金融機関が変わったら支店は選び直す
    if (nameField === 'bankName') {
      form.setValue('branchCode', '', { shouldDirty: true })
      form.setValue('branchName', '', { shouldDirty: true })
    }
  }
  return { form, names, onChange }
}

/** 金融機関（マスタからコード・名称・カナで検索） */
export function BankSelect({ field, ...a11y }: Props) {
  const { t } = useTranslation()
  const { names, onChange } = useSelect(field, 'bankName')
  const remote = useMemo(() => bankRemoteOptions(names), [names])
  return (
    <OptionCombobox
      {...a11y}
      value={(field.value as string) || undefined}
      onChange={onChange}
      onBlur={field.onBlur}
      remote={remote}
      placeholder={t('bankAccount.hints.bankPlaceholder')}
      disabled={field.disabled}
    />
  )
}

/** 支店（選んだ金融機関の支店から検索）。金融機関を選ぶまでは選べない */
export function BranchSelect({ field, ...a11y }: Props) {
  const { t } = useTranslation()
  const { form, names, onChange } = useSelect(field, 'branchName')
  const bankCode = useWatch({ control: form.control, name: 'bankCode' })
  const remote = useMemo(
    () => (bankCode ? branchRemoteOptions(bankCode, names) : undefined),
    [bankCode, names],
  )
  return (
    <OptionCombobox
      {...a11y}
      value={(field.value as string) || undefined}
      onChange={onChange}
      onBlur={field.onBlur}
      remote={remote}
      placeholder={t(
        bankCode ? 'bankAccount.hints.branchPlaceholder' : 'bankAccount.hints.selectBankFirst',
      )}
      disabled={field.disabled || !bankCode}
    />
  )
}
