import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlertIcon } from 'lucide-react'
import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import {
  useForm,
  useFormState,
  useWatch,
  type DefaultValues,
  type FieldErrors,
  type FieldPath,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'
import { ApiError, isOptimisticLockError } from '../../core/request'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '../../ui/form'
import { cn } from '../../lib/utils'
import { FieldControl } from './field-control'
import { LeaveGuard } from '../leave-guard'
import { SectionTitle } from '../section-title'
import { AiFillPanel } from './ai-fill-panel'
import { gridClass, spanClass, type FormColumns } from './grid'
import { FormPreview } from './form-preview'
import { ListField } from './list-field'
import { isRequired, toFieldPath } from './schema-utils'
import type { FieldConfig } from './types'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySchema = z.ZodType<FieldValues, any>

export interface SchemaFormProps<S extends AnySchema> {
  /** zod schema：同时负责校验和类型推导 */
  schema: S
  fields: FieldConfig<z.input<S>>[]
  defaultValues?: DefaultValues<z.input<S>>
  onSubmit: (values: z.output<S>, form: UseFormReturn<z.input<S>, unknown, z.output<S>>) => unknown
  /** form 元素 id，用于外部按钮 form={id} 提交 */
  id?: string
  /** 列数（默认 1）。3・4 列在中等宽度的画面上为 2 列，字段用 span 占多列 */
  columns?: FormColumns
  className?: string
  /** 是否显示必填标识（红色 *），默认 true；登录页等简单表单可关闭 */
  requiredMark?: boolean
  /**
   * 只读显示当前输入的内容（确认画面），输入控件隐藏但保留输入值；提交仍会校验并调用 onSubmit。
   * 一般不直接用，由 ModalForm / DrawerForm 的 confirm 控制
   */
  preview?: boolean
  /**
   * 有未保存的修改时，离开页面前确认（独立页面的新建 / 编辑表单使用；弹窗、抽屉表单不需要）。
   * 保存成功后的页面跳转在 onSubmit 中进行，不会被拦截
   */
  confirmLeave?: boolean
  /**
   * 「AI 填入」：粘贴邮件、签名等文字（或附加图片、PDF），由 AI 读取后填入各项目，用户确认后再提交。
   * 后台未启用 AI（raku.ai.enabled）或当前用户没有权限时不显示。context 是表单的说明（如「客户信息」），
   * 帮助 AI 理解内容。密码、自定义控件、远程搜索的下拉框不填写
   */
  aiFill?: boolean | { context?: string }
  /** 初次显示时把焦点放到输入项：true 为第一个显示中的项目，也可指定项目名（登录页等只有一个表单的画面使用） */
  autoFocus?: boolean | FieldPath<z.input<S>>
  /** 表单底部（按钮区），可拿到 form 实例 */
  footer?: ReactNode | ((form: UseFormReturn<z.input<S>, unknown, z.output<S>>) => ReactNode)
}

/**
 * 配置驱动表单
 * @example
 * <SchemaForm schema={userFormSchema} fields={[{ name: 'name', label: '姓名' }]} onSubmit={save} />
 */
export function SchemaForm<S extends AnySchema>({
  schema,
  fields,
  defaultValues,
  onSubmit,
  id,
  columns = 1,
  className,
  footer,
  requiredMark = true,
  preview = false,
  confirmLeave = false,
  aiFill,
  autoFocus = false,
}: SchemaFormProps<S>) {
  const form = useForm<z.input<S>, unknown, z.output<S>>({
    resolver: zodResolver(schema),
    defaultValues,
  })

  // defaultValues 内容变化（如编辑不同记录）时重置；用序列化比较，避免字面量对象每次渲染都触发
  const defaultsKey = JSON.stringify(defaultValues ?? {})
  useEffect(() => {
    form.reset(defaultValues)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultsKey])

  useEffect(() => {
    if (!autoFocus) return
    const name =
      typeof autoFocus === 'string'
        ? autoFocus
        : fields.find((f) => f.type !== 'list' && !f.hidden?.(form.getValues()))?.name
    // 等首次渲染后的 reset 完成、各项目登记了 ref 后再设定焦点
    if (!name) return
    const timer = setTimeout(() => form.setFocus(name as FieldPath<z.input<S>>))
    return () => clearTimeout(timer)
    // 只在初次显示时
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 用于 hidden 联动；useWatch 兼容 React Compiler
  const values = useWatch({ control: form.control }) as z.input<S>

  // 表单级错误：不属于任何显示中的输入项（项目间检查不指定 path、后台未指定字段的业务错误等）
  const { errors, submitCount, isDirty, isSubmitting } = useFormState({ control: form.control })
  const formErrors = formLevelMessages(errors, visibleNames(fields, values))
  const alertRef = useRef<HTMLDivElement>(null)
  const hasFormErrors = formErrors.length > 0
  // 修改某一项时 RHF 只重新校验该项：有表单级的校验错误时重新校验整个表单，改正后错误随即消失
  const hasSchemaFormError = '' in errors
  const valuesKey = JSON.stringify(values)
  useEffect(() => {
    if (hasSchemaFormError) void form.trigger()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valuesKey])
  useEffect(() => {
    if (hasFormErrors) alertRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [hasFormErrors, submitCount])

  return (
    <Form {...form}>
      <form
        id={id}
        noValidate
        onSubmit={form.handleSubmit(async (v) => {
          try {
            await onSubmit(v, form)
          } catch (e) {
            // 后台返回的字段错误显示到对应字段下；业务错误显示在表单上方
            showServerErrors(form, e, visibleNames(fields, values), listNames(fields))
          }
        })}
        className={cn('space-y-4', className)}
      >
        {hasFormErrors && (
          <div
            ref={alertRef}
            role="alert"
            data-slot="form-errors"
            className="flex scroll-mt-20 gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            {formErrors.length === 1 ? (
              <p>{formErrors[0]}</p>
            ) : (
              <ul className="list-disc space-y-0.5 pl-4">
                {formErrors.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {aiFill && !preview && (
          <AiFillPanel
            form={form}
            fields={fields}
            values={values}
            context={typeof aiFill === 'object' ? aiFill.context : undefined}
          />
        )}
        {preview && <FormPreview fields={fields} values={values} columns={columns} />}
        {sectionsOf(fields.filter((f) => !f.hidden?.(values))).map((group, gi) => {
          const grid = (
            <div className={cn('grid gap-4', gridClass(columns))} hidden={preview}>
              {group.fields.map((config) =>
                config.type === 'list' ? (
                  <div key={config.name} className={spanClass(columns, config.span, true)}>
                    <ListField
                      form={form as never}
                      config={config as FieldConfig}
                      values={values}
                      schema={schema}
                      requiredMark={requiredMark}
                    />
                  </div>
                ) : (
                  <FormField
                    key={config.name}
                    control={form.control}
                    name={config.name}
                    render={({ field }) => {
                      const required =
                        requiredMark &&
                        (config.required ?? isRequired(schema, config as FieldConfig))
                      return (
                        <FormItem
                          className={cn(
                            // 同一行的另一项下方有说明文字时（行变高），标签和输入框仍靠上对齐
                            'content-start',
                            spanClass(columns, config.span),
                          )}
                        >
                          {config.label && (
                            <FormLabel required={required}>{config.label}</FormLabel>
                          )}
                          <FormControl aria-required={required || undefined}>
                            {config.render ? (
                              config.render(field as never)
                            ) : (
                              <FieldControl
                                config={config as FieldConfig}
                                field={field as never}
                                currency={
                                  typeof config.currency === 'function'
                                    ? config.currency(values)
                                    : config.currency
                                }
                              />
                            )}
                          </FormControl>
                          {config.description && (
                            <FormDescription>
                              {typeof config.description === 'function'
                                ? config.description(values)
                                : config.description}
                            </FormDescription>
                          )}
                          <FormMessage />
                        </FormItem>
                      )
                    }}
                  />
                ),
              )}
            </div>
          )
          if (group.section === undefined) return <Fragment key={gi}>{grid}</Fragment>
          return (
            <section
              key={gi}
              aria-label={group.section}
              data-slot="form-section"
              className="space-y-3 pt-2"
              hidden={preview}
            >
              <SectionTitle className="border-b pb-2">{group.section}</SectionTitle>
              {grid}
            </section>
          )
        })}
        {typeof footer === 'function' ? footer(form) : footer}
        {confirmLeave && <LeaveGuard when={isDirty && !isSubmitting} />}
      </form>
    </Form>
  )
}

/** 把相邻、section 相同的字段归为一组（没有 section 的字段为 undefined 组） */
function sectionsOf<T extends FieldValues>(fields: FieldConfig<T>[]) {
  const groups: { section?: string; fields: FieldConfig<T>[] }[] = []
  for (const f of fields) {
    const last = groups.at(-1)
    if (last && last.section === f.section) last.fields.push(f)
    else groups.push({ section: f.section, fields: [f] })
  }
  return groups
}

/** list 类型（明细行）的字段名 */
function listNames<T extends FieldValues>(fields: FieldConfig<T>[]) {
  return new Set<string>(fields.filter((f) => f.type === 'list').map((f) => f.name))
}

function visibleNames<T extends FieldValues>(fields: FieldConfig<T>[], values: T) {
  return new Set<string>(fields.filter((f) => !f.hidden?.(values)).map((f) => f.name))
}

/** 后台返回的业务错误（输入有误、冲突等）显示在表单上方；权限、网络、乐观锁等仍由请求层统一提示 */
const FORM_ERROR_STATUSES = [400, 409, 422]

/**
 * 后台错误：fieldErrors 中显示中的字段显示到该字段下，其余（及未指定字段的业务错误）显示在表单上方，
 * 并关闭请求层弹出的同一信息的提示，避免重复。明细行的 `lines[0].unitPrice` 显示到该行的单元格下。
 */
function showServerErrors<T extends FieldValues>(
  form: UseFormReturn<T, unknown, unknown>,
  error: unknown,
  names: Set<string>,
  lists: Set<string>,
) {
  if (!(error instanceof ApiError)) return
  const others: string[] = []
  if (error.fieldErrors) {
    let first = true
    for (const [key, message] of Object.entries(error.fieldErrors)) {
      const name = toFieldPath(key)
      const top = name.split('.')[0]
      if (names.has(name) || (lists.has(top) && names.has(top))) {
        form.setError(name as FieldPath<T>, { type: 'server', message }, { shouldFocus: first })
        first = false
      } else {
        others.push(message)
      }
    }
  } else if (FORM_ERROR_STATUSES.includes(error.status) && !isOptimisticLockError(error)) {
    others.push(error.message)
    toast.dismiss(error.message) // 请求层的提示以信息为 id
  }
  others.forEach((message, i) =>
    form.setError(`root.server${i}` as FieldPath<T>, { type: 'server', message }),
  )
}

/** 表单级错误信息：root（后台）、''（zod 未指定 path）、不在显示中的字段的错误 */
function formLevelMessages(errors: FieldErrors, names: Set<string>): string[] {
  const messages: string[] = []
  const collect = (e: unknown) => {
    if (!e || typeof e !== 'object') return
    const { message } = e as { message?: unknown }
    if (typeof message === 'string' && message) messages.push(message)
    else
      for (const v of Object.values(e))
        if (v && typeof v === 'object' && !('nodeName' in v)) collect(v)
  }
  for (const [key, value] of Object.entries(errors)) {
    if (key === 'root') Object.values(value ?? {}).forEach(collect)
    else if (!names.has(key)) collect(value)
  }
  return [...new Set(messages)]
}
