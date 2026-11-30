import { useState, type ComponentProps } from 'react'
import { formatAmount, isAmount, normalizeAmount } from '../core/money'
import { useLocale } from '../i18n/use-locale'
import { cn } from '../lib/utils'
import { Input } from '../ui/input'

interface AmountInputProps extends Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> {
  /** 金额字符串（不带千位分隔符） */
  value?: string | null
  onChange?: (value: string) => void
  /** 币种代码：显示在右侧，并按其小数位显示 */
  currency?: string | null
}

/**
 * 金额输入框：编辑时显示原始数字，离开后显示千位分隔符（USD 按 2 位小数补齐）。
 * 值始终是不带分隔符的字符串（不转 number，避免浮点误差）；离开时把全角数字、逗号规范化。
 */
export function AmountInput({
  value,
  onChange,
  onFocus,
  onBlur,
  currency,
  className,
  ...props
}: AmountInputProps) {
  const { lang } = useLocale()
  const [editing, setEditing] = useState(false)
  const raw = value ?? ''
  const shown =
    !editing && raw && isAmount(raw)
      ? formatAmount(raw, lang, currency ? { currency, display: 'none' } : {})
      : raw
  return (
    <div className="relative">
      <Input
        inputMode="decimal"
        autoComplete="off"
        {...props}
        className={cn('text-right tabular-nums', currency && 'pr-14', className)}
        value={shown}
        onChange={(e) => onChange?.(e.target.value)}
        onFocus={(e) => {
          setEditing(true)
          onFocus?.(e)
        }}
        onBlur={(e) => {
          setEditing(false)
          const v = normalizeAmount(e.target.value)
          if (v !== e.target.value) onChange?.(v)
          onBlur?.(e)
        }}
      />
      {currency && (
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
          {currency}
        </span>
      )}
    </div>
  )
}
