import type { ControllerRenderProps, FieldValues } from 'react-hook-form'
import { Checkbox } from '../../ui/checkbox'
import { Input } from '../../ui/input'
import { RadioGroup, RadioGroupItem } from '../../ui/radio-group'
import { Switch } from '../../ui/switch'
import { Textarea } from '../../ui/textarea'
import { DatePicker } from '../date-picker'
import { OptionSelect } from '../option-select'
import { normalizeAmount } from '../../core/money'
import { cn } from '../../lib/utils'
import type { FieldConfig } from './types'

/** shadcn FormControl 通过 Slot 注入的无障碍属性，需落到真正的控件上 */
interface ControlA11yProps {
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

interface Props extends ControlA11yProps {
  config: FieldConfig
  field: ControllerRenderProps<FieldValues, string>
  /** amount 类型的币种（由 SchemaForm 按当前表单值算出） */
  currency?: string
}

/** 根据字段类型渲染对应控件，新增类型只需在这里加一个 case */
export function FieldControl({ config, field, currency, ...a11y }: Props) {
  const { type = 'input', placeholder, options = [] } = config
  const disabled = config.disabled || field.disabled
  switch (type) {
    case 'textarea':
      return (
        <Textarea
          placeholder={placeholder}
          {...field}
          {...a11y}
          value={field.value ?? ''}
          disabled={disabled}
        />
      )
    case 'number':
      return (
        <Input
          type="number"
          placeholder={placeholder}
          {...field}
          {...a11y}
          value={field.value ?? ''}
          onChange={(e) =>
            field.onChange(e.target.value === '' ? undefined : e.target.valueAsNumber)
          }
          disabled={disabled}
        />
      )
    case 'amount':
      // 文本框输入，值始终是字符串（不转 number，避免浮点误差）；失去焦点时规范化全角、逗号
      return (
        <div className="relative">
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder={placeholder}
            {...field}
            {...a11y}
            className={cn('text-right tabular-nums', currency && 'pr-14')}
            value={field.value ?? ''}
            onBlur={(e) => {
              const v = normalizeAmount(e.target.value)
              if (v !== e.target.value) field.onChange(v)
              field.onBlur()
            }}
            disabled={disabled}
          />
          {currency && (
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
              {currency}
            </span>
          )}
        </div>
      )
    case 'select':
      return (
        <OptionSelect
          value={field.value || undefined}
          onChange={(v) => field.onChange(v ?? '')}
          onBlur={field.onBlur}
          options={options}
          placeholder={placeholder}
          disabled={disabled}
          {...a11y}
        />
      )
    case 'radio':
      return (
        <RadioGroup
          value={field.value ?? ''}
          onValueChange={field.onChange}
          disabled={disabled}
          className="flex flex-wrap gap-4"
          {...a11y}
        >
          {options.map((o) => (
            <label key={o.value} className="flex items-center gap-2 text-sm">
              <RadioGroupItem value={o.value} disabled={o.disabled} />
              {o.label}
            </label>
          ))}
        </RadioGroup>
      )
    case 'checkbox':
      return (
        <Checkbox
          checked={!!field.value}
          onCheckedChange={field.onChange}
          disabled={disabled}
          {...a11y}
        />
      )
    case 'switch':
      return (
        <Switch
          checked={!!field.value}
          onCheckedChange={field.onChange}
          disabled={disabled}
          {...a11y}
        />
      )
    case 'date':
      return (
        <DatePicker
          value={field.value}
          onChange={field.onChange}
          placeholder={placeholder}
          disabled={disabled}
          {...a11y}
        />
      )
    case 'password':
      return (
        <Input
          type="password"
          placeholder={placeholder}
          {...field}
          {...a11y}
          value={field.value ?? ''}
          disabled={disabled}
        />
      )
    default:
      return (
        <Input
          placeholder={placeholder}
          {...field}
          {...a11y}
          value={field.value ?? ''}
          disabled={disabled}
        />
      )
  }
}
