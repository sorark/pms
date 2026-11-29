import { format, parseISO } from 'date-fns'
import { CalendarIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DateRange } from 'react-day-picker'
import { Button } from '../ui/button'
import { Calendar } from '../ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import { useLocale } from '../i18n/use-locale'
import { cn } from '../lib/utils'

const FMT = 'yyyy-MM-dd'
const toDate = (v?: string) => (v ? parseISO(v) : undefined)
const toStr = (d?: Date) => (d ? format(d, FMT) : undefined)

interface DatePickerProps {
  /** yyyy-MM-dd 字符串，便于表单和 URL 序列化 */
  value?: string
  onChange?: (value?: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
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
  ...a11y
}: DatePickerProps) {
  const { t } = useTranslation()
  const { dateLocale } = useLocale()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          disabled={disabled}
          {...a11y}
          className={cn(
            'w-full justify-start font-normal',
            !value && 'text-muted-foreground',
            className,
          )}
        >
          <CalendarIcon />
          {value || placeholder || t('date.pick')}
          {value && !disabled && (
            <XIcon
              aria-label={t('date.clear')}
              className="ml-auto opacity-50 hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation()
                onChange?.(undefined)
              }}
            />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          locale={dateLocale}
          selected={toDate(value)}
          defaultMonth={toDate(value)}
          onSelect={(d) => {
            onChange?.(toStr(d))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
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
}

export function DateRangePicker({
  value,
  onChange,
  placeholder,
  disabled,
  className,
}: DateRangePickerProps) {
  const { t } = useTranslation()
  const { dateLocale } = useLocale()
  const selected: DateRange | undefined = value?.from
    ? { from: toDate(value.from), to: toDate(value.to) }
    : undefined
  const label = value?.from
    ? `${value.from} ~ ${value.to ?? ''}`
    : (placeholder ?? t('date.pickRange'))
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          disabled={disabled}
          className={cn(
            'w-full justify-start font-normal',
            !value?.from && 'text-muted-foreground',
            className,
          )}
        >
          <CalendarIcon />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          locale={dateLocale}
          numberOfMonths={2}
          selected={selected}
          defaultMonth={selected?.from}
          onSelect={(r) =>
            onChange?.(r?.from ? { from: toStr(r.from), to: toStr(r.to) } : undefined)
          }
        />
      </PopoverContent>
    </Popover>
  )
}
