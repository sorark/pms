import type { ControllerRenderProps, FieldValues } from 'react-hook-form'
import { Checkbox } from '../../ui/checkbox'
import { Input } from '../../ui/input'
import { RadioGroup, RadioGroupItem } from '../../ui/radio-group'
import { Switch } from '../../ui/switch'
import { Textarea } from '../../ui/textarea'
import { textareaMinHeight } from '../../lib/utils'
import { DatePicker } from '../date-picker'
import { OptionSelect } from '../option-select'
import { OptionCombobox } from '../option-combobox'
import { OptionLabel } from '../option-label'
import { AmountInput } from '../amount-input'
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
export function FieldControl({ config, field, currency, ...rest }: Props) {
  // FormControl（Slot）还会传入 ref（为空），不能覆盖 field.ref，否则出错时无法定位到该字段
  const { ref: _slotRef, ...a11y } = rest as ControlA11yProps & { ref?: unknown }
  const { type = 'input', placeholder, options = [] } = config
  const disabled = config.disabled || field.disabled
  // 离开输入框时整理输入值（input / textarea），如平假名转片假名、全角转半角；值不变时不触发修改
  const onBlur = () => {
    if (config.normalize && typeof field.value === 'string') {
      const next = config.normalize(field.value)
      if (next !== field.value) field.onChange(next)
    }
    field.onBlur()
  }
  switch (type) {
    case 'textarea': {
      // 空白时按提示文字变高，输入后又缩回内容的高度：多行的提示文字至少保持它的行数
      const placeholderRows = typeof placeholder === 'string' ? placeholder.split('\n').length : 0
      const minRows = Math.max(config.rows ?? 0, placeholderRows > 1 ? placeholderRows : 0)
      return (
        <Textarea
          placeholder={placeholder}
          {...field}
          {...a11y}
          onBlur={onBlur}
          value={field.value ?? ''}
          disabled={disabled}
          style={minRows ? { minHeight: textareaMinHeight(minRows) } : undefined}
        />
      )
    }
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
      return (
        <AmountInput
          placeholder={placeholder}
          {...field}
          {...a11y}
          currency={currency}
          disabled={disabled}
        />
      )
    case 'select':
      return (
        <OptionSelect
          value={field.value || undefined}
          onChange={(v) => field.onChange(v ?? '')}
          onBlur={field.onBlur}
          options={options}
          emptyLabel={config.emptyLabel}
          placeholder={placeholder}
          disabled={disabled}
          {...a11y}
        />
      )
    case 'combobox':
      return (
        <OptionCombobox
          value={field.value || undefined}
          onChange={(v) => field.onChange(v ?? '')}
          onBlur={field.onBlur}
          options={options}
          remote={config.remote}
          emptyLabel={config.emptyLabel}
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
              <OptionLabel code={o.code} label={o.label} />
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
          onBlur={onBlur}
          value={field.value ?? ''}
          disabled={disabled}
        />
      )
  }
}
