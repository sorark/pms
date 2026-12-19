import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { FieldValues } from 'react-hook-form'
import { Amount } from '../amount'
import { Descriptions } from '../descriptions'
import { OptionLabel } from '../option-label'
import { RemoteOptionLabel } from '../option-combobox'
import { spanOf, type FormColumns } from './grid'
import type { FieldConfig } from './types'

interface FormPreviewProps<T extends FieldValues> {
  fields: FieldConfig<T>[]
  values: T
  columns?: FormColumns
}

/**
 * 表单内容的只读显示（确认画面）：按字段配置显示选项名称、是/否、金额等，隐藏的字段不显示。
 */
export function FormPreview<T extends FieldValues>({
  fields,
  values,
  columns = 1,
}: FormPreviewProps<T>) {
  return (
    <Descriptions
      columns={columns}
      items={fields
        .filter((f) => !f.hidden?.(values))
        .map((config) => ({
          label: config.label,
          value: (
            <PreviewValue
              config={config as FieldConfig}
              value={values[config.name as keyof T]}
              values={values}
            />
          ),
          span: spanOf(columns, config.span, config.type === 'list'),
        }))}
    />
  )
}

function isEmpty(value: unknown) {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  )
}

/** render 自定义控件的值：文字、数字直接显示，对象取 name / label（如上传的文件） */
function plainText(value: unknown): string {
  if (Array.isArray(value)) return value.map(plainText).join(', ')
  if (value && typeof value === 'object') {
    const o = value as { name?: unknown; label?: unknown }
    return String(o.name ?? o.label ?? '')
  }
  return String(value)
}

function PreviewValue({
  config,
  value,
  values,
}: {
  config: FieldConfig
  value: unknown
  values: FieldValues
}): ReactNode {
  const { t } = useTranslation()
  if (config.preview) return config.preview(value, values)
  const { type = 'input' } = config
  if (type === 'list') return <ListPreview config={config} rows={value} values={values} />
  if (type === 'checkbox' || type === 'switch') return value ? t('common.yes') : t('common.no')
  if (isEmpty(value)) return <span className="text-muted-foreground">-</span>
  switch (type) {
    case 'select':
    case 'radio':
    case 'combobox': {
      const v = String(value)
      if (type === 'combobox' && config.remote)
        return <RemoteOptionLabel remote={config.remote} value={v} />
      const option = config.options?.find((o) => o.value === v)
      return option ? <OptionLabel code={option.code} label={option.label} /> : v
    }
    case 'amount': {
      const currency =
        typeof config.currency === 'function' ? config.currency(values) : config.currency
      return <Amount value={String(value)} currency={currency} />
    }
    case 'password':
      return '••••••••'
    case 'textarea':
      return <span className="whitespace-pre-wrap">{String(value)}</span>
    default:
      return config.render ? plainText(value) : String(value)
  }
}

/** 明细行的只读显示：表格（隐藏的项目显示为空） */
function ListPreview({
  config,
  rows,
  values,
}: {
  config: FieldConfig
  rows: unknown
  values: FieldValues
}) {
  const list = Array.isArray(rows) ? (rows as FieldValues[]) : []
  if (!list.length) return <span className="text-muted-foreground">-</span>
  const items = config.itemFields ?? []
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50">
          <tr>
            <th className="w-8 px-2 py-1.5 text-center font-medium">#</th>
            {items.map((f) => (
              <th key={f.name} className="px-2 py-1.5 text-left font-medium">
                {f.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((row, i) => (
            <tr key={i} className="border-t">
              <td className="px-2 py-1.5 text-center text-muted-foreground">{i + 1}</td>
              {items.map((f) => (
                <td key={f.name} className="px-2 py-1.5">
                  {f.hidden?.(row, values) ? null : (
                    <PreviewValue
                      config={
                        {
                          ...f,
                          currency:
                            typeof f.currency === 'function' ? f.currency(row, values) : f.currency,
                        } as FieldConfig
                      }
                      value={row[f.name]}
                      values={row}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
