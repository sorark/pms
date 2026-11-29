import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, type ReactNode } from 'react'
import {
  useForm,
  useWatch,
  type DefaultValues,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form'
import type { z } from 'zod'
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
        onSubmit={form.handleSubmit((v) => onSubmit(v, form))}
        className={cn('space-y-4', className)}
      >
        <div className={cn('grid gap-4', columns === 2 && 'sm:grid-cols-2')}>
          {fields
            .filter((f) => !f.hidden?.(values))
            .map((config) => (
              <FormField
                key={config.name}
                control={form.control}
                name={config.name}
                render={({ field }) => (
                  <FormItem className={cn(columns === 2 && config.span === 2 && 'sm:col-span-2')}>
                    {config.label && <FormLabel>{config.label}</FormLabel>}
                    <FormControl>
                      {config.render ? (
                        config.render(field as never)
                      ) : (
                        <FieldControl config={config as FieldConfig} field={field as never} />
                      )}
                    </FormControl>
                    {config.description && <FormDescription>{config.description}</FormDescription>}
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
        </div>
        {typeof footer === 'function' ? footer(form) : footer}
      </form>
    </Form>
  )
}
