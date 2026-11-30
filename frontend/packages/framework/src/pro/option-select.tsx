import { useTranslation } from 'react-i18next'
import { useCoarsePointer } from '../core/hooks/use-media-query'
import { cn } from '../lib/utils'
import { NativeSelect, NativeSelectOption } from '../ui/native-select'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { OptionLabel } from './option-label'
import { codeWidth, optionText, textOf } from './option-match'
import type { Option } from './schema-form/types'

/** Radix Select 不允许空字符串作为选项值，内部用它表示「空」 */
const EMPTY = '__empty'

export interface OptionSelectProps {
  value?: string
  /** 选中「空」选项时为 undefined */
  onChange: (value?: string) => void
  options: Option[]
  placeholder?: string
  /** 设置后在最前面增加一个空值选项（如「全部」） */
  emptyLabel?: string
  /**
   * 是否用系统原生下拉框：'auto'（默认）触摸屏上用原生，鼠标操作时用自定义下拉框。
   * 选项文字不是纯文本（如带图标）时始终用自定义下拉框。
   */
  native?: 'auto' | boolean
  disabled?: boolean
  className?: string
  onBlur?: () => void
  id?: string
  'aria-label'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

/** 单选下拉框：电脑上为自定义下拉框，手机/平板上为系统原生选择器 */
export function OptionSelect({
  value,
  onChange,
  options,
  placeholder,
  emptyLabel,
  native = 'auto',
  disabled,
  className,
  onBlur,
  ...a11y
}: OptionSelectProps) {
  const { t } = useTranslation()
  const coarse = useCoarsePointer()
  const allText = options.every((o) => textOf(o.label) !== '' || o.label === '')
  const useNative = allText && (native === 'auto' ? coarse : native)
  const hint = placeholder ?? t('common.pleaseSelect')
  const width = codeWidth(options)

  if (useNative) {
    return (
      <NativeSelect
        wrapperClassName={cn('w-full', className)}
        className={cn(!value && emptyLabel === undefined && 'text-muted-foreground')}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || undefined)}
        onBlur={onBlur}
        disabled={disabled}
        {...a11y}
      >
        {emptyLabel !== undefined ? (
          <NativeSelectOption value="">{emptyLabel}</NativeSelectOption>
        ) : (
          <NativeSelectOption value="" disabled hidden>
            {hint}
          </NativeSelectOption>
        )}
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value} disabled={o.disabled}>
            {optionText(o)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    )
  }

  return (
    <Select
      value={value ?? (emptyLabel !== undefined ? EMPTY : '')}
      onValueChange={(v) => onChange(v === EMPTY ? undefined : v)}
      disabled={disabled}
    >
      <SelectTrigger className={cn('w-full', className)} onBlur={onBlur} {...a11y}>
        <SelectValue placeholder={hint} />
      </SelectTrigger>
      <SelectContent>
        {emptyLabel !== undefined && <SelectItem value={EMPTY}>{emptyLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
            <OptionLabel code={o.code} label={o.label} codeWidth={width} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
