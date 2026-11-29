import { useTranslation } from 'react-i18next'
import type { ControllerRenderProps, FieldValues } from 'react-hook-form'
import { Checkbox } from '../../ui/checkbox'
import { Input } from '../../ui/input'
import { RadioGroup, RadioGroupItem } from '../../ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Switch } from '../../ui/switch'
import { Textarea } from '../../ui/textarea'
import { DatePicker } from '../date-picker'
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
}

/** 根据字段类型渲染对应控件，新增类型只需在这里加一个 case */
export function FieldControl({ config, field, ...a11y }: Props) {
  const { t } = useTranslation()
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
    case 'select':
      return (
        <Select value={field.value ?? ''} onValueChange={field.onChange} disabled={disabled}>
          <SelectTrigger className="w-full" onBlur={field.onBlur} {...a11y}>
            <SelectValue placeholder={placeholder ?? t('common.pleaseSelect')} />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
