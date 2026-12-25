import { useMemo } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { OptionCombobox } from '@sorark/raku/pro'
import { bankName, bankRemoteOptions, branchName, branchRemoteOptions } from '@/services/banks'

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
  /** 設定すると先頭に空の選択肢を置き、選ぶと未選択に戻せる（任意項目の振込元など） */
  emptyLabel?: string
}

/** 選んだときに名称も設定する（name: bankName / branchName）。値が変わらない場合は何もしない */
function useSelect(field: Props['field'], nameField: 'bankName' | 'branchName') {
  const form = useFormContext<BankForm>()
  const onChange = (value?: string) => {
    const code = value ?? ''
    if (code === field.value) return
    field.onChange(code)
    const name =
      nameField === 'bankName' ? bankName(code) : branchName(form.getValues('bankCode'), code)
    form.setValue(nameField, code ? name : '', { shouldDirty: true })
    // 金融機関が変わったら支店は選び直す
    if (nameField === 'bankName') {
      form.setValue('branchCode', '', { shouldDirty: true })
      form.setValue('branchName', '', { shouldDirty: true })
    }
  }
  return { form, onChange }
}

/** 金融機関（マスタからコード・名称・カナで検索） */
export function BankSelect({ field, emptyLabel, ...a11y }: Props) {
  const { t } = useTranslation()
  const { onChange } = useSelect(field, 'bankName')
  const remote = useMemo(() => bankRemoteOptions(), [])
  return (
    <OptionCombobox
      {...a11y}
      value={(field.value as string) || undefined}
      onChange={onChange}
      onBlur={field.onBlur}
      remote={remote}
      emptyLabel={emptyLabel}
      placeholder={t('bankAccount.hints.bankPlaceholder')}
      disabled={field.disabled}
    />
  )
}

/** 支店（選んだ金融機関の支店から検索）。金融機関を選ぶまでは選べない */
export function BranchSelect({ field, emptyLabel, ...a11y }: Props) {
  const { t } = useTranslation()
  const { form, onChange } = useSelect(field, 'branchName')
  const bankCode = useWatch({ control: form.control, name: 'bankCode' })
  const remote = useMemo(() => (bankCode ? branchRemoteOptions(bankCode) : undefined), [bankCode])
  return (
    <OptionCombobox
      {...a11y}
      value={(field.value as string) || undefined}
      onChange={onChange}
      onBlur={field.onBlur}
      remote={remote}
      emptyLabel={emptyLabel}
      placeholder={t(
        bankCode ? 'bankAccount.hints.branchPlaceholder' : 'bankAccount.hints.selectBankFirst',
      )}
      disabled={field.disabled || !bankCode}
    />
  )
}
