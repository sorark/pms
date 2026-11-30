import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { FieldValues } from 'react-hook-form'
import type { z } from 'zod'
import { Button } from '../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../ui/sheet'
import { cn } from '../lib/utils'
import { SchemaForm, type SchemaFormProps } from './schema-form'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySchema = z.ZodType<FieldValues, any>

export interface ModalFormProps<S extends AnySchema> extends Omit<
  SchemaFormProps<S>,
  'id' | 'footer' | 'onSubmit'
> {
  title: ReactNode
  description?: ReactNode
  /** 触发按钮（非受控用法） */
  trigger?: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** 返回 Promise：resolve 后自动关闭，reject 则保持打开 */
  onSubmit: (values: z.output<S>) => unknown | Promise<unknown>
  submitText?: string
  cancelText?: string
  /** 弹窗宽度 class，如 sm:max-w-2xl */
  widthClassName?: string
}

function useModalState(open?: boolean, onOpenChange?: (o: boolean) => void) {
  const [inner, setInner] = useState(false)
  const isOpen = open ?? inner
  const setOpen = (o: boolean) => {
    if (open === undefined) setInner(o)
    onOpenChange?.(o)
  }
  return [isOpen, setOpen] as const
}

function useSubmit<S extends AnySchema>(
  onSubmit: ModalFormProps<S>['onSubmit'],
  close: () => void,
) {
  const [submitting, setSubmitting] = useState(false)
  const handle = async (values: z.output<S>) => {
    setSubmitting(true)
    // 失败时保持弹窗打开；错误交给 SchemaForm（字段错误显示在字段下，其他错误已由请求层提示）
    try {
      await onSubmit(values)
      close()
    } finally {
      setSubmitting(false)
    }
  }
  return { submitting, handle }
}

/** 弹窗表单：Dialog + SchemaForm，提交自动 loading、成功自动关闭 */
export function ModalForm<S extends AnySchema>({
  title,
  description,
  trigger,
  open,
  onOpenChange,
  onSubmit,
  submitText,
  cancelText,
  widthClassName,
  ...formProps
}: ModalFormProps<S>) {
  const { t } = useTranslation()
  const formId = useId()
  const [isOpen, setOpen] = useModalState(open, onOpenChange)
  const { submitting, handle } = useSubmit<S>(onSubmit, () => setOpen(false))

  return (
    <Dialog open={isOpen} onOpenChange={(o) => !submitting && setOpen(o)}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className={widthClassName}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? undefined : 'sr-only'}>
            {description ?? title}
          </DialogDescription>
        </DialogHeader>
        {isOpen && <SchemaForm {...formProps} id={formId} onSubmit={handle} />}
        {/* 手机全屏时按钮固定在底部，左右各占一半 */}
        <DialogFooter className="max-md:sticky max-md:bottom-0 max-md:-mx-4 max-md:mt-auto max-md:-mb-4 max-md:grid max-md:grid-cols-2 max-md:border-t max-md:bg-background max-md:px-4 max-md:pt-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
            {cancelText ?? t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {submitText ?? t('common.ok')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** 抽屉表单：适合字段较多的场景 */
export function DrawerForm<S extends AnySchema>({
  title,
  description,
  trigger,
  open,
  onOpenChange,
  onSubmit,
  submitText,
  cancelText,
  widthClassName = 'sm:max-w-lg',
  ...formProps
}: ModalFormProps<S>) {
  const { t } = useTranslation()
  const formId = useId()
  const [isOpen, setOpen] = useModalState(open, onOpenChange)
  const { submitting, handle } = useSubmit<S>(onSubmit, () => setOpen(false))

  return (
    <Sheet open={isOpen} onOpenChange={(o) => !submitting && setOpen(o)}>
      {trigger && <SheetTrigger asChild>{trigger}</SheetTrigger>}
      <SheetContent className={cn('max-md:w-full', widthClassName)}>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className={description ? undefined : 'sr-only'}>
            {description ?? title}
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4">
          {isOpen && <SchemaForm {...formProps} id={formId} onSubmit={handle} />}
        </div>
        <SheetFooter className="flex-row justify-end">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
            {cancelText ?? t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {submitText ?? t('common.ok')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
