import { ChevronDownIcon, ChevronRightIcon, CopyIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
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
import { ListAiRowsButton } from './list-ai-rows'
import { isRequired, listItemSchema } from './schema-utils'
import type { FieldConfig, ListAiRows, ListItemField, ListItemGroup } from './types'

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

/** 有值（展开可折叠的附属行用） */
const filled = (v: unknown) => v != null && v !== '' && !(Array.isArray(v) && !v.length)

/**
 * 明细行（SchemaForm 的 list 类型）：可添加、复制、删除的行，每行的项目由 itemFields 配置。
 * 表格布局一行一条（group 指定的项目放在行下方的附属行），卡片布局每行一张卡片；手机上都显示为卡片。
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
  const rowDisabled = (f: ListItemField, i: number) =>
    typeof f.disabled === 'function' ? f.disabled(rowValues[i] ?? {}, values) : !!f.disabled
  // 按行禁用的项目设为 disabledValue（如单位变更后精算固定为「无」）
  const resets = rowValues.flatMap((row, i) =>
    itemFields
      .filter(
        (f) =>
          f.disabledValue !== undefined &&
          rowDisabled(f, i) &&
          !Object.is(row?.[f.name], f.disabledValue),
      )
      .map((f) => [`${name}.${i}.${f.name}`, f.disabledValue] as const),
  )
  useEffect(() => {
    for (const [path, value] of resets) form.setValue(path, value, { shouldDirty: true })
  })
  // 行数等整个列表的错误（z.array().min() 等、后台指定为列表本身的错误）
  const listError = get(errors, name) as { message?: string; root?: { message?: string } }
  const listMessage = listError?.message ?? listError?.root?.message
  const layout = mobile ? 'card' : (config.listLayout ?? 'table')
  const rowLabel = (i: number) => t('form.list.row', { row: i + 1 })
  const disabled = config.disabled

  // 表格布局：附属行（group）的项目不占列
  const groups = layout === 'table' ? (config.itemGroups ?? []) : []
  const grouped = new Set(groups.map((g) => g.name))
  const columns = itemFields.filter((f) => !f.group || !grouped.has(f.group))
  const groupFields = (g: ListItemGroup, i: number) =>
    itemFields.filter((f) => f.group === g.name && visible(f, i))
  const collapsibleFields = (i: number) =>
    groups.filter((g) => g.collapsible).flatMap((g) => groupFields(g, i))
  // 用户展开 / 收起的行（rows 的 id）。未操作的行：有值（与新行的初始值不同）时展开
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [initial] = useState(() => config.newItem?.() ?? {})
  const changed = (f: ListItemField, v: unknown) => filled(v) && v !== initial[f.name]
  const isOpen = (rowId: string, i: number) => {
    const fs = collapsibleFields(i)
    // 有错误时始终展开，否则错误看不到
    if (fs.some((f) => get(errors, `${name}.${i}.${f.name}`))) return true
    return expanded[rowId] ?? fs.some((f) => changed(f, rowValues[i]?.[f.name]))
  }
  const hasToggle = groups.some((g) => g.collapsible)
  const actionsColumn = !disabled || hasToggle

  const cell = (f: ListItemField, i: number, mode: 'table' | 'card' | 'detail') => (
    <FormField
      key={f.name}
      control={form.control}
      name={`${name}.${i}.${f.name}`}
      render={({ field }) => (
        <FormItem
          className={cn(
            'content-start gap-1.5',
            mode === 'card' && SPAN[f.span ?? 1],
            mode === 'detail' && !f.width && 'min-w-48 flex-1',
          )}
          style={mode === 'detail' && f.width ? { width: f.width } : undefined}
        >
          <FormLabel required={required(f)} className={cn(mode === 'table' && 'sr-only')}>
            {mode === 'table'
              ? t('form.list.cell', { label: textOf(f.label), row: i + 1 })
              : f.label}
          </FormLabel>
          <FormControl aria-required={required(f) || undefined}>
            {f.render ? (
              f.render(field as never)
            ) : (
              <FieldControl
                config={{ ...f, disabled: rowDisabled(f, i) || disabled } as FieldConfig}
                field={field as never}
                currency={
                  typeof f.currency === 'function'
                    ? f.currency(rowValues[i] ?? {}, values)
                    : f.currency
                }
              />
            )}
          </FormControl>
          {mode !== 'table' && f.description && <FormDescription>{f.description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  )

  const toggle = (rowId: string, i: number) => {
    if (!collapsibleFields(i).length) return null
    const open = isOpen(rowId, i)
    const label = t(open ? 'form.list.collapse' : 'form.list.expand', { row: i + 1 })
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        title={label}
        aria-expanded={open}
        className={cn(open && 'bg-accent text-primary')}
        onClick={() => setExpanded((e) => ({ ...e, [rowId]: !open }))}
      >
        {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
      </Button>
    )
  }

  const actions = (i: number, extra?: ReactNode) =>
    disabled ? (
      extra && <div className="flex justify-end">{extra}</div>
    ) : (
      <div className="flex justify-end gap-0.5">
        {extra}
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
              {columns.map((f) => (
                // 最小宽度也设为列宽：项目多时不被压缩（放不下时表格横向滚动）
                <TableHead key={f.name} style={{ width: f.width, minWidth: f.width }}>
                  <span
                    data-required={required(f) || undefined}
                    className="data-[required=true]:before:mr-0.5 data-[required=true]:before:text-destructive data-[required=true]:before:content-['*']"
                  >
                    {f.label}
                  </span>
                </TableHead>
              ))}
              {actionsColumn && <TableHead className={hasToggle && !disabled ? 'w-28' : 'w-20'} />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, i) => {
              const open = hasToggle && isOpen(row.id, i)
              const shown = groups
                .map((g) => ({ g, fields: groupFields(g, i) }))
                .filter(({ g, fields }) => fields.length && (!g.collapsible || open))
              return (
                <Fragment key={row.id}>
                  <TableRow
                    aria-label={rowLabel(i)}
                    className={cn(
                      // 展开按钮（aria-expanded）不使整行变色
                      'hover:bg-transparent has-aria-expanded:bg-transparent',
                      shown.length && 'border-b-0',
                    )}
                  >
                    <TableCell className="pt-4 text-center align-top text-muted-foreground">
                      {i + 1}
                    </TableCell>
                    {columns.map((f) => (
                      <TableCell key={f.name} className="align-top whitespace-normal">
                        {visible(f, i) && cell(f, i, 'table')}
                      </TableCell>
                    ))}
                    {actionsColumn && (
                      <TableCell className="pt-3 align-top">
                        {actions(i, hasToggle && toggle(row.id, i))}
                      </TableCell>
                    )}
                  </TableRow>
                  {shown.length > 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell />
                      <TableCell colSpan={columns.length} className="pt-0 whitespace-normal">
                        <div
                          role="group"
                          aria-label={t('form.list.detail', { row: i + 1 })}
                          // 浅灰底与主行区分，输入控件（透明背景）设为白底
                          className="space-y-3 rounded-md border bg-muted/30 p-3 [&_.border-input]:bg-background dark:[&_.border-input]:bg-input/30"
                        >
                          {shown.map(({ g, fields }) => (
                            <div
                              key={g.name}
                              role="group"
                              aria-label={textOf(g.label) || undefined}
                              className="space-y-2"
                            >
                              <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                                {g.label && (
                                  <span className="mt-6 shrink-0 rounded bg-primary/10 px-1.5 py-1 text-xs font-medium text-primary">
                                    {g.label}
                                  </span>
                                )}
                                {fields.map((f) => cell(f, i, 'detail'))}
                              </div>
                              {g.description && (
                                <p className="text-xs text-muted-foreground">{g.description}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </TableCell>
                      {actionsColumn && <TableCell />}
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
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
              {itemFields.filter((f) => visible(f, i)).map((f) => cell(f, i, 'card'))}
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
      {!disabled && config.addable !== false && rows.length < maxItems && (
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
      {!disabled && config.aiRows && (
        <ListAiRowsButton
          form={form}
          config={config as FieldConfig & { aiRows: ListAiRows }}
          count={rows.length}
          append={(added) => append(added)}
        />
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
