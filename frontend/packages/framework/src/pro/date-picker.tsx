import { format, parseISO } from 'date-fns'
import { CalendarIcon, XIcon } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import type { DateRange } from 'react-day-picker'
import { Button } from '../ui/button'
import { Calendar } from '../ui/calendar'
import { Input } from '../ui/input'
import { useCoarsePointer } from '../core/hooks/use-media-query'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import { useLocale } from '../i18n/use-locale'
import { cn } from '../lib/utils'

const FMT = 'yyyy-MM-dd'
/** 年份下拉框的默认范围：今年前 100 年（生日等）～ 后 10 年 */
const YEARS_BEFORE = 100
const YEARS_AFTER = 10
const toDate = (v?: string) => (v ? parseISO(v) : undefined)
const toStr = (d?: Date) => (d ? format(d, FMT) : undefined)

interface DatePickerProps {
  /** yyyy-MM-dd 字符串，便于表单和 URL 序列化 */
  value?: string
  onChange?: (value?: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  /** 是否用系统原生日期选择器：'auto'（默认）触摸屏上用原生 */
  native?: 'auto' | boolean
  /** 年份下拉框的范围，默认今年前 100 年 ～ 后 10 年 */
  fromYear?: number
  toYear?: number
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

export function DatePicker({
  value,
  onChange,
  placeholder,
  disabled,
  className,
  native = 'auto',
  fromYear,
  toYear,
  ...a11y
}: DatePickerProps) {
  const { t } = useTranslation()
  const dropdown = useDropdownProps(fromYear, toYear)
  const [open, setOpen] = useState(false)
  const coarse = useCoarsePointer()
  if (native === 'auto' ? coarse : native) {
    return (
      <Input
        type="date"
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value || undefined)}
        disabled={disabled}
        // 表单中由 <label for=id> 命名；单独使用时才用占位文字作为名称
        aria-label={a11y.id ? undefined : (placeholder ?? t('date.pick'))}
        className={cn('block appearance-none', !value && 'text-placeholder', className)}
        {...a11y}
      />
    )
  }
  return (
    <Clearable
      show={!!value && !disabled}
      onClear={() => onChange?.(undefined)}
      className={className}
    >
      {(clear) => (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              data-input-control
              disabled={disabled}
              {...a11y}
              {...clear}
              className={cn(
                'w-full justify-start font-normal',
                value && 'pr-9',
                !value && 'text-placeholder',
              )}
            >
              <CalendarIcon />
              {value || placeholder || t('date.pick')}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              {...dropdown}
              selected={toDate(value)}
              defaultMonth={toDate(value)}
              onSelect={(d) => {
                onChange?.(toStr(d))
                setOpen(false)
              }}
            />
          </PopoverContent>
        </Popover>
      )}
    </Clearable>
  )
}

/** 日历标题为年、月下拉框（可以直接跳到某年某月，不用一个月一个月翻） */
function useDropdownProps(fromYear?: number, toYear?: number) {
  const { t } = useTranslation()
  const { dateLocale } = useLocale()
  const year = new Date().getFullYear()
  return {
    locale: dateLocale,
    captionLayout: 'dropdown' as const,
    startMonth: new Date(fromYear ?? year - YEARS_BEFORE, 0),
    endMonth: new Date(toYear ?? year + YEARS_AFTER, 11),
    // 月份按界面语言显示（1月 / Jan）
    formatters: { formatMonthDropdown: (d: Date) => format(d, 'LLL', { locale: dateLocale }) },
    labels: {
      labelYearDropdown: () => t('date.year'),
      labelMonthDropdown: () => t('date.month'),
      labelPrevious: () => t('date.prevMonth'),
      labelNext: () => t('date.nextMonth'),
    },
  }
}

interface TriggerProps {
  ref: Ref<HTMLButtonElement>
  onKeyDown: (e: KeyboardEvent) => void
  'aria-keyshortcuts'?: string
}

/**
 * 清除按钮：放在触发按钮旁边（不能放在按钮里面——按钮内的图标不接收点击，且按钮不能嵌套）。
 * 鼠标点 ×，键盘在控件上按 Delete / Backspace；清除后焦点回到控件。
 */
function Clearable({
  show,
  onClear,
  className,
  children,
}: {
  show: boolean
  onClear: () => void
  className?: string
  children: (trigger: TriggerProps) => ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLButtonElement>(null)
  const clear = () => {
    onClear()
    ref.current?.focus()
  }
  return (
    <div className={cn('relative w-full', className)}>
      {children({
        ref,
        onKeyDown: (e) => {
          if (show && (e.key === 'Delete' || e.key === 'Backspace')) {
            e.preventDefault()
            clear()
          }
        },
        'aria-keyshortcuts': show ? 'Delete' : undefined,
      })}
      {show && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          tabIndex={-1}
          aria-label={t('date.clear')}
          title={t('date.clear')}
          className="absolute top-1/2 right-1 size-7 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          onClick={clear}
        >
          <XIcon />
        </Button>
      )}
    </div>
  )
}

export interface DateRangeValue {
  from?: string
  to?: string
}

interface DateRangePickerProps {
  value?: DateRangeValue
  onChange?: (value?: DateRangeValue) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  /** 是否用系统原生日期选择器：'auto'（默认）触摸屏上用两个原生日期框 */
  native?: 'auto' | boolean
  /** 年份下拉框的范围，默认今年前 100 年 ～ 后 10 年 */
  fromYear?: number
  toYear?: number
}

export function DateRangePicker({
  value,
  onChange,
  placeholder,
  disabled,
  className,
  native = 'auto',
  fromYear,
  toYear,
}: DateRangePickerProps) {
  const { t } = useTranslation()
  const dropdown = useDropdownProps(fromYear, toYear)
  const coarse = useCoarsePointer()
  if (native === 'auto' ? coarse : native) {
    const set = (patch: DateRangeValue) => {
      const next = { ...value, ...patch }
      onChange?.(next.from || next.to ? next : undefined)
    }
    return (
      <div className={cn('flex items-center gap-2', className)}>
        <DatePicker
          native
          value={value?.from}
          onChange={(from) => set({ from })}
          placeholder={t('date.from')}
          disabled={disabled}
        />
        <span className="text-muted-foreground">~</span>
        <DatePicker
          native
          value={value?.to}
          onChange={(to) => set({ to })}
          placeholder={t('date.to')}
          disabled={disabled}
        />
      </div>
    )
  }
  const selected: DateRange | undefined = value?.from
    ? { from: toDate(value.from), to: toDate(value.to) }
    : undefined
  const label = value?.from
    ? `${value.from} ~ ${value.to ?? ''}`
    : (placeholder ?? t('date.pickRange'))
  return (
    <Clearable
      show={!!value?.from && !disabled}
      onClear={() => onChange?.(undefined)}
      className={className}
    >
      {(clear) => (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              data-input-control
              disabled={disabled}
              {...clear}
              className={cn(
                'w-full justify-start font-normal',
                value?.from && 'pr-9',
                !value?.from && 'text-placeholder',
              )}
            >
              <CalendarIcon />
              {label}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="range"
              {...dropdown}
              numberOfMonths={2}
              selected={selected}
              defaultMonth={selected?.from}
              onSelect={(r) =>
                onChange?.(r?.from ? { from: toStr(r.from), to: toStr(r.to) } : undefined)
              }
            />
          </PopoverContent>
        </Popover>
      )}
    </Clearable>
  )
}
