import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react'
import { amountScale, currencyDigits, formatAmount, isAmount, normalizeAmount } from '../core/money'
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
 *
 * 输入框里的值始终是原始数字，分隔符格式用覆盖在上面的文字显示：聚焦时值不变，
 * 浏览器的全选（Tab 进入）和光标位置都不受影响。
 *
 * 右侧币种只占文字的实际宽度（量出宽度后设置右内边距），数字可用的宽度尽量大；量不到（测试环境等）时留固定宽度。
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
  const label = useRef<HTMLSpanElement>(null)
  const [labelWidth, setLabelWidth] = useState(0)
  // 币种文字的宽度（字体加载后会变，用 ResizeObserver 跟随）
  useLayoutEffect(() => {
    const el = label.current
    if (!el) return
    const measure = () => setLabelWidth(el.offsetWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [currency])
  // 右内边距：币种文字距右边框 12px + 文字宽度 + 与数字的间隔 6px
  const padRight = currency && labelWidth > 0 ? { paddingRight: 12 + labelWidth + 6 } : undefined
  const raw = value ?? ''
  // 只格式化合法且小数位不超过币种的值；不合法的原样显示，避免四舍五入掩盖错误（JPY 1000.5 不能显示成 1,001）
  const formatted =
    !editing && raw && isAmount(raw) && (!currency || amountScale(raw) <= currencyDigits(currency))
      ? formatAmount(raw, lang, currency ? { currency, display: 'none' } : {})
      : null
  return (
    <div className="relative" data-slot="amount-input">
      <Input
        inputMode="decimal"
        autoComplete="off"
        {...props}
        className={cn(
          'text-right tabular-nums',
          currency && !padRight && 'pr-14',
          formatted && 'text-transparent',
          className,
        )}
        style={{ ...padRight, ...props.style }}
        value={raw}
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
      {formatted && (
        <span
          aria-hidden="true"
          data-slot="amount-display"
          className={cn(
            'pointer-events-none absolute inset-y-0 right-px flex items-center text-base tabular-nums md:text-sm',
            !currency ? 'pr-3' : !padRight && 'pr-14',
            props.disabled && 'opacity-50',
          )}
          style={padRight}
        >
          {formatted}
        </span>
      )}
      {currency && (
        <span
          ref={label}
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
        >
          {currency}
        </span>
      )}
    </div>
  )
}
