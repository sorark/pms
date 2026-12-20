import { ChevronDownIcon, ChevronRightIcon, CopyIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  get,
  useFieldArray,
  useFormState,
  useWatch,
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

/** 表单中列表以外的值的签名：变化时各行重新渲染（按表单值显示 / 隐藏、币种等） */
function outerSignature(values: FieldValues, name: string) {
  const { [name]: _list, ...outer } = values ?? {}
  try {
    return JSON.stringify(outer)
  } catch {
    return String(Math.random())
  }
}

/** 各行共用、只在配置变化时变化的内容 */
interface RowContext {
  form: UseFormReturn<FieldValues, unknown, unknown>
  name: string
  itemFields: ListItemField[]
  columns: ListItemField[]
  groups: ListItemGroup[]
  layout: 'table' | 'card'
  disabled?: boolean
  hasToggle: boolean
  actionsColumn: boolean
  initial: FieldValues
  required: (f: ListItemField) => boolean
  copy: (i: number) => void
  copyMode: 'insert' | 'next'
  removable: boolean
  rowNumbers: boolean
  remove: (i: number) => void
  toggle: (rowId: string, open: boolean) => void
}

interface RowProps {
  ctx: RowContext
  index: number
  rowId: string
  /** 用户展开 / 收起的状态（未操作时为 undefined） */
  expanded: boolean | undefined
  canCopy: boolean
  canRemove: boolean
  /** 列表以外的值的签名（变化时重新渲染） */
  outer: string
}

/**
 * 明细行（SchemaForm 的 list 类型）：可添加、复制、删除的行，每行的项目由 itemFields 配置。
 * 表格布局一行一条（group 指定的项目放在行下方的附属行），卡片布局每行一张卡片；手机上都显示为卡片。
 *
 * 性能：每行是单独的组件，只订阅本行的值；输入某一行时其他行不重新渲染（行数多的表，如一个月的每一天）。
 * 列表以外的值变化时各行都重新渲染。
 */
export function ListField({ form, config, values, schema, requiredMark }: ListFieldProps) {
  const { t } = useTranslation()
  const mobile = useIsMobile()
  const { name, itemFields = [], minItems = 0, maxItems = Infinity } = config
  const { fields: rows, append, insert, remove } = useFieldArray({ control: form.control, name })
  const { errors } = useFormState({ control: form.control, name, exact: true })
  const rowValues = (get(values, name) as FieldValues[] | undefined) ?? []
  const itemSchema = listItemSchema(schema, name)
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
  const disabled = config.disabled

  // 用户展开 / 收起的行（rows 的 id）。未操作的行：有值（与新行的初始值不同）时展开
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [initial] = useState(() => config.newItem?.() ?? {})
  // 行的操作用最新的函数（各行的 memo 不受影响）
  const latest = useRef({ insert, remove })
  useLayoutEffect(() => {
    latest.current = { insert, remove }
  })

  // 表格布局：附属行（group）的项目不占列
  const shape = useMemo(() => {
    const groups = layout === 'table' ? (config.itemGroups ?? []) : []
    const grouped = new Set(groups.map((g) => g.name))
    const hasToggle = groups.some((g) => g.collapsible)
    return {
      columns: itemFields.filter((f) => !f.group || !grouped.has(f.group)),
      groups,
      hasToggle,
      actionsColumn: !disabled || hasToggle,
    }
  }, [itemFields, config.itemGroups, layout, disabled])
  const required = useCallback(
    (f: ListItemField) => requiredMark && (f.required ?? isRequired(itemSchema, f as FieldConfig)),
    [requiredMark, itemSchema],
  )
  const copyMode = config.copyMode ?? 'insert'
  const copyExclude = config.copyExclude
  const copyRow = useCallback(
    (i: number) => {
      const source = copyOf((form.getValues(`${name}.${i}`) as FieldValues) ?? {})
      if (copyMode === 'insert') return latest.current.insert(i + 1, source)
      // 复制到下一行：保留下一行的 copyExclude 项目（如日期）与 id
      const target = (form.getValues(`${name}.${i + 1}`) as FieldValues | undefined) ?? {}
      const kept = Object.fromEntries(
        [...(copyExclude ?? []), 'id']
          .filter((k) => k in target)
          .map((k) => [k, target[k]] as const),
      )
      form.setValue(`${name}.${i + 1}`, { ...source, ...kept }, { shouldDirty: true })
    },
    [form, name, copyMode, copyExclude],
  )
  const removeRow = useCallback((i: number) => latest.current.remove(i), [])
  const toggleRow = useCallback(
    (rowId: string, open: boolean) => setExpanded((e) => ({ ...e, [rowId]: open })),
    [],
  )
  const ctx = useMemo<RowContext>(
    () => ({
      ...shape,
      form,
      name,
      itemFields,
      layout,
      disabled,
      initial,
      required,
      copy: copyRow,
      copyMode,
      removable: config.removable !== false,
      rowNumbers: config.rowNumbers !== false,
      remove: removeRow,
      toggle: toggleRow,
    }),
    [
      shape,
      form,
      name,
      itemFields,
      layout,
      disabled,
      initial,
      required,
      copyRow,
      copyMode,
      config.removable,
      config.rowNumbers,
      removeRow,
      toggleRow,
    ],
  )

  const outer = outerSignature(values, name)
  const rowNodes = rows.map((row, i) => (
    <ListRow
      key={row.id}
      ctx={ctx}
      index={i}
      rowId={row.id}
      expanded={expanded[row.id]}
      canCopy={copyMode === 'next' ? i < rows.length - 1 : rows.length < maxItems}
      canRemove={rows.length > minItems}
      outer={outer}
    />
  ))

  let body: ReactNode
  if (!rows.length) {
    body = (
      <p className="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
        {t('form.list.empty')}
      </p>
    )
  } else if (layout === 'table') {
    body = (
      <div
        className={cn(
          'rounded-md border',
          // 内部滚动、表头固定（行多的表，如一个月的每一天）
          config.listMaxHeight && 'overflow-auto [&_[data-slot=table-container]]:overflow-visible',
        )}
        style={config.listMaxHeight ? { maxHeight: config.listMaxHeight } : undefined}
      >
        <Table>
          <TableHeader
            className={cn(
              config.listMaxHeight &&
                'sticky top-0 z-10 bg-muted shadow-[0_1px_0_var(--color-border)]',
            )}
          >
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              {config.rowNumbers !== false && <TableHead className="w-10 text-center">#</TableHead>}
              {shape.columns.map((f) => (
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
              {shape.actionsColumn && (
                <TableHead
                  className={
                    shape.hasToggle && !disabled
                      ? 'w-28'
                      : config.removable === false
                        ? 'w-12'
                        : 'w-20'
                  }
                />
              )}
            </TableRow>
          </TableHeader>
          <TableBody>{rowNodes}</TableBody>
        </Table>
      </div>
    )
  } else {
    body = <div className="space-y-3">{rowNodes}</div>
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

/** 一行（表格的主行 + 附属行，或一张卡片）：只订阅本行的值与错误 */
const ListRow = memo(function ListRow({
  ctx,
  index: i,
  rowId,
  expanded,
  canCopy,
  canRemove,
}: RowProps) {
  const { t } = useTranslation()
  const { form, name, itemFields, columns, groups, layout, disabled } = ctx
  const row = (useWatch({ control: form.control, name: `${name}.${i}` }) ?? {}) as FieldValues
  const { errors } = useFormState({ control: form.control, name: `${name}.${i}` })
  // 整个表单的值：按行显示 / 隐藏、币种等的函数用（列表以外的值变化时由 outer 触发重新渲染）
  const values = form.getValues()
  const visible = (f: ListItemField) => !f.hidden?.(row, values)
  const rowDisabled = (f: ListItemField) =>
    typeof f.disabled === 'function' ? f.disabled(row, values) : !!f.disabled
  const rowLabel = t('form.list.row', { row: i + 1 })

  const groupFields = (g: ListItemGroup) =>
    itemFields.filter((f) => f.group === g.name && visible(f))
  const collapsibleFields = groups.filter((g) => g.collapsible).flatMap((g) => groupFields(g))
  const changed = (f: ListItemField, v: unknown) => filled(v) && v !== ctx.initial[f.name]
  // 有错误时始终展开，否则错误看不到
  const open =
    ctx.hasToggle &&
    (collapsibleFields.some((f) => get(errors, `${name}.${i}.${f.name}`)) ||
      (expanded ?? collapsibleFields.some((f) => changed(f, row[f.name]))))

  const cell = (f: ListItemField, mode: 'table' | 'card' | 'detail') => (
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
          <FormLabel required={ctx.required(f)} className={cn(mode === 'table' && 'sr-only')}>
            {mode === 'table'
              ? t('form.list.cell', { label: textOf(f.label), row: i + 1 })
              : f.label}
          </FormLabel>
          <FormControl aria-required={ctx.required(f) || undefined}>
            {f.render ? (
              f.render(field as never)
            ) : (
              <FieldControl
                config={{ ...f, disabled: rowDisabled(f) || disabled } as FieldConfig}
                field={field as never}
                currency={typeof f.currency === 'function' ? f.currency(row, values) : f.currency}
              />
            )}
          </FormControl>
          {mode !== 'table' && f.description && <FormDescription>{f.description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  )

  const toggle = () => {
    if (!collapsibleFields.length) return null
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
        onClick={() => ctx.toggle(rowId, !open)}
      >
        {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
      </Button>
    )
  }

  const actions = (extra?: ReactNode) =>
    disabled ? (
      extra && <div className="flex justify-end">{extra}</div>
    ) : (
      <div className="flex justify-end gap-0.5">
        {extra}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t(ctx.copyMode === 'next' ? 'form.list.copyNext' : 'form.list.copy', {
            row: i + 1,
          })}
          title={t(ctx.copyMode === 'next' ? 'form.list.copyNext' : 'form.list.copy', {
            row: i + 1,
          })}
          disabled={!canCopy}
          onClick={() => ctx.copy(i)}
        >
          <CopyIcon />
        </Button>
        {ctx.removable && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('form.list.remove', { row: i + 1 })}
            title={t('form.list.remove', { row: i + 1 })}
            disabled={!canRemove}
            onClick={() => ctx.remove(i)}
          >
            <Trash2Icon className="text-destructive" />
          </Button>
        )}
      </div>
    )

  if (layout === 'card')
    return (
      <div role="group" aria-label={rowLabel} className="space-y-3 rounded-md border p-3 md:p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-muted-foreground">{rowLabel}</span>
          {actions()}
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          {itemFields.filter((f) => visible(f)).map((f) => cell(f, 'card'))}
        </div>
      </div>
    )

  const shown = groups
    .map((g) => ({ g, fields: groupFields(g) }))
    .filter(({ g, fields }) => fields.length && (!g.collapsible || open))
  return (
    <>
      <TableRow
        aria-label={rowLabel}
        className={cn(
          // 展开按钮（aria-expanded）不使整行变色
          'hover:bg-transparent has-aria-expanded:bg-transparent',
          shown.length && 'border-b-0',
        )}
      >
        {ctx.rowNumbers && (
          <TableCell className="pt-4 text-center align-top text-muted-foreground">
            {i + 1}
          </TableCell>
        )}
        {columns.map((f) => (
          <TableCell key={f.name} className="align-top whitespace-normal">
            {visible(f) && cell(f, 'table')}
          </TableCell>
        ))}
        {ctx.actionsColumn && (
          <TableCell className="pt-3 align-top">{actions(ctx.hasToggle && toggle())}</TableCell>
        )}
      </TableRow>
      {shown.length > 0 && (
        <TableRow className="hover:bg-transparent">
          {ctx.rowNumbers && <TableCell />}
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
                    {fields.map((f) => cell(f, 'detail'))}
                  </div>
                  {g.description && (
                    <p className="text-xs text-muted-foreground">{g.description}</p>
                  )}
                </div>
              ))}
            </div>
          </TableCell>
          {ctx.actionsColumn && <TableCell />}
        </TableRow>
      )}
    </>
  )
})
