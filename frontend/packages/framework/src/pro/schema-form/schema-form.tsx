import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, type ReactNode } from 'react'
import {
  useForm,
  useWatch,
  type DefaultValues,
  type FieldPath,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'
import { ApiError } from '../../core/request'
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
import { FormPreview } from './form-preview'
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
  columns?: 1 | 2
  className?: string
  /** 是否显示必填标识（红色 *），默认 true；登录页等简单表单可关闭 */
  requiredMark?: boolean
  /**
   * 只读显示当前输入的内容（确认画面），输入控件隐藏但保留输入值；提交仍会校验并调用 onSubmit。
   * 一般不直接用，由 ModalForm / DrawerForm 的 confirm 控制
   */
  preview?: boolean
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

  // 用于 hidden 联动；useWatch 兼容 React Compiler
  const values = useWatch({ control: form.control }) as z.input<S>

  return (
    <Form {...form}>
      <form
        id={id}
        noValidate
        onSubmit={form.handleSubmit(async (v) => {
          try {
            await onSubmit(v, form)
          } catch (e) {
            // 后台返回的字段错误显示到对应字段下；其他错误已由请求层提示
            showServerFieldErrors(form, e, visibleNames(fields, values))
          }
        })}
        className={cn('space-y-4', className)}
      >
        {preview && <FormPreview fields={fields} values={values} columns={columns} />}
        <div className={cn('grid gap-4', columns === 2 && 'sm:grid-cols-2')} hidden={preview}>
          {fields
            .filter((f) => !f.hidden?.(values))
            .map((config) => (
              <FormField
                key={config.name}
                control={form.control}
                name={config.name}
                render={({ field }) => {
                  const required =
                    requiredMark && (config.required ?? isRequired(schema, config as FieldConfig))
                  return (
                    <FormItem className={cn(columns === 2 && config.span === 2 && 'sm:col-span-2')}>
                      {config.label && <FormLabel required={required}>{config.label}</FormLabel>}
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
                        <FormDescription>{config.description}</FormDescription>
                      )}
                      <FormMessage />
                    </FormItem>
                  )
                }}
              />
            ))}
        </div>
        {typeof footer === 'function' ? footer(form) : footer}
      </form>
    </Form>
  )
}

/** 字段对应的 zod schema（只支持顶层字段；对象外层有 transform/pipe 时取输入端） */
function fieldSchema(schema: unknown, name: string): z.ZodType | undefined {
  let s = schema as { shape?: Record<string, z.ZodType>; def?: { type?: string; in?: unknown } }
  while (s && !s.shape && s.def?.type === 'pipe') s = s.def.in as typeof s
  return s?.shape?.[name]
}

/** 按 schema 推断是否必填：控件的「空值」校验不通过即为必填 */
function isRequired(schema: unknown, config: FieldConfig): boolean {
  if (config.render || config.type === 'checkbox' || config.type === 'switch') return false
  const s = fieldSchema(schema, config.name)
  if (!s) return false
  const empty = config.type === 'number' ? undefined : ''
  return !s.safeParse(empty).success
}

function visibleNames<T extends FieldValues>(fields: FieldConfig<T>[], values: T) {
  return new Set<string>(fields.filter((f) => !f.hidden?.(values)).map((f) => f.name))
}

/** 把 ApiError.fieldErrors 设置到表单字段上；表单中没有的字段，用提示框显示 */
function showServerFieldErrors<T extends FieldValues>(
  form: UseFormReturn<T, unknown, unknown>,
  error: unknown,
  names: Set<string>,
) {
  if (!(error instanceof ApiError) || !error.fieldErrors) return
  const others: string[] = []
  let first = true
  for (const [name, message] of Object.entries(error.fieldErrors)) {
    if (names.has(name)) {
      form.setError(name as FieldPath<T>, { type: 'server', message }, { shouldFocus: first })
      first = false
    } else {
      others.push(message)
    }
  }
  if (others.length) toast.error(others[0])
}
