import { cn } from '../lib/utils'
import { useLocale } from '../i18n/use-locale'
import type { FormatAmountOptions } from '../core/money'

interface AmountProps extends FormatAmountOptions {
  /** 金额字符串（接口返回值），空时显示 empty */
  value: string | null | undefined
  empty?: string
  className?: string
}

/** 显示金额：千分位、币种小数位与符号，等宽数字；放在表格中配合列的 meta.align = 'right' */
export function Amount({ value, currency, display, empty = '-', className }: AmountProps) {
  const { formatAmount } = useLocale()
  const text = formatAmount(value, { currency, display })
  return (
    <span className={cn('tabular-nums', !text && 'text-muted-foreground', className)}>
      {text || empty}
    </span>
  )
}
