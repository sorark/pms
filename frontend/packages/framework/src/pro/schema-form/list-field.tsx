import { CopyIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  get,
  useFieldArray,
  useFormState,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form'
import { useIsMobile } from '../../core/hooks/use-media-query'
import { cn } from '../../lib/utils'
import { Button } from '../../ui/button'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '../../ui/form'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { textOf } from './ai-fields'
import { FieldControl } from './field-control'
import { isRequired, listItemSchema } from './schema-utils'
import type { FieldConfig, ListItemField } from './types'

interface ListFieldProps {
  form: UseFormReturn<FieldValues, unknown, unknown>
  config: FieldConfig
  /** 整个表单的当前值（按行显示 / 隐藏、币种用） */
  values: FieldValues
  schema: unknown
  requiredMark: boolean
}

const SPAN = { 1: '', 2: 'md:col-span-2', 3: 'md:col-span-3', 4: 'md:col-span-4' } as const

/** 复制行：不带 id（数据库中的行 ID），作为新行保存 */
const copyOf = (row: FieldValues): FieldValues => {
  const { id: _id, ...rest } = structuredClone(row)
  return rest
}

/**
 * 明细行（SchemaForm 的 list 类型）：可添加、复制、删除的行，每行的项目由 itemFields 配置。
 * 表格布局一行一条，卡片布局每行一张卡片；手机上都显示为卡片。
 */
export function ListField({ form, config, values, schema, requiredMark }: ListFieldProps) {
  const { t } = useTranslation()
  const mobile = useIsMobile()
  const { name, itemFields = [], minItems = 0, maxItems = Infinity } = config
  const { fields: rows, append, insert, remove } = useFieldArray({ control: form.control, name })
  const { errors } = useFormState({ control: form.control, name })
  const rowValues = (get(values, name) as FieldValues[] | undefined) ?? []
  const itemSchema = listItemSchema(schema, name)
  const required = (f: ListItemField) =>
    requiredMark && (f.required ?? isRequired(itemSchema, f as FieldConfig))
  const visible = (f: ListItemField, i: number) => !f.hidden?.(rowValues[i] ?? {}, values)
  // 行数等整个列表的错误（z.array().min() 等、后台指定为列表本身的错误）
  const listError = get(errors, name) as { message?: string; root?: { message?: string } }
  const listMessage = listError?.message ?? listError?.root?.message
  const layout = mobile ? 'card' : (config.listLayout ?? 'table')
  const rowLabel = (i: number) => t('form.list.row', { row: i + 1 })
  const disabled = config.disabled

  const cell = (f: ListItemField, i: number, table: boolean) => (
    <FormField
      key={f.name}
      control={form.control}
      name={`${name}.${i}.${f.name}`}
      render={({ field }) => (
        <FormItem className={cn('content-start gap-1.5', !table && SPAN[f.span ?? 1])}>
          <FormLabel required={required(f)} className={cn(table && 'sr-only')}>
            {table ? t('form.list.cell', { label: textOf(f.label), row: i + 1 }) : f.label}
          </FormLabel>
          <FormControl aria-required={required(f) || undefined}>
            {f.render ? (
              f.render(field as never)
            ) : (
              <FieldControl
                config={{ ...f, disabled: f.disabled || disabled } as FieldConfig}
                field={field as never}
                currency={
                  typeof f.currency === 'function'
                    ? f.currency(rowValues[i] ?? {}, values)
                    : f.currency
                }
              />
            )}
          </FormControl>
          {!table && f.description && <FormDescription>{f.description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  )

  const actions = (i: number) =>
    disabled ? null : (
      <div className="flex justify-end gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('form.list.copy', { row: i + 1 })}
          title={t('form.list.copy', { row: i + 1 })}
          disabled={rows.length >= maxItems}
          onClick={() => insert(i + 1, copyOf(rowValues[i] ?? {}))}
        >
          <CopyIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('form.list.remove', { row: i + 1 })}
          title={t('form.list.remove', { row: i + 1 })}
          disabled={rows.length <= minItems}
          onClick={() => remove(i)}
        >
          <Trash2Icon className="text-destructive" />
        </Button>
      </div>
    )

  let body: ReactNode
  if (!rows.length) {
    body = (
      <p className="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
        {t('form.list.empty')}
      </p>
    )
  } else if (layout === 'table') {
    body = (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="w-10 text-center">#</TableHead>
              {itemFields.map((f) => (
                <TableHead key={f.name} style={{ width: f.width }}>
                  <span
                    data-required={required(f) || undefined}
                    className="data-[required=true]:before:mr-0.5 data-[required=true]:before:text-destructive data-[required=true]:before:content-['*']"
                  >
                    {f.label}
                  </span>
                </TableHead>
              ))}
              {!disabled && <TableHead className="w-20" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, i) => (
              <TableRow key={row.id} aria-label={rowLabel(i)} className="hover:bg-transparent">
                <TableCell className="pt-4 text-center align-top text-muted-foreground">
                  {i + 1}
                </TableCell>
                {itemFields.map((f) => (
                  <TableCell key={f.name} className="align-top whitespace-normal">
                    {visible(f, i) && cell(f, i, true)}
                  </TableCell>
                ))}
                {!disabled && <TableCell className="pt-3 align-top">{actions(i)}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    )
  } else {
    body = (
      <div className="space-y-3">
        {rows.map((row, i) => (
          <div
            key={row.id}
            role="group"
            aria-label={rowLabel(i)}
            className="space-y-3 rounded-md border p-3 md:p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">{rowLabel(i)}</span>
              {actions(i)}
            </div>
            <div className="grid gap-4 md:grid-cols-4">
              {itemFields.filter((f) => visible(f, i)).map((f) => cell(f, i, false))}
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-2" role="group" aria-label={textOf(config.label) || undefined}>
      {config.label && <div className="text-sm leading-none font-medium">{config.label}</div>}
      {body}
      {listMessage && <p className="text-sm text-destructive">{listMessage}</p>}
      {!disabled && rows.length < maxItems && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => append(config.newItem?.() ?? {})}
        >
          <PlusIcon />
          {config.addText ?? t('form.list.add')}
        </Button>
      )}
      {config.description && (
        <p className="text-sm text-muted-foreground">
          {typeof config.description === 'function'
            ? config.description(values)
            : config.description}
        </p>
      )}
    </div>
  )
}
