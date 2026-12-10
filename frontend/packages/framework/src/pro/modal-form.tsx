import { useId, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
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
import { ApiError } from '../core/request'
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
  /**
   * 提交前显示确认画面：校验通过后只读显示输入内容，点「确定」才提交，可「返回修改」。
   * 默认不显示；提交后不能撤回、内容较多等业务规格要求时开启。
   * 后台返回字段错误时自动回到输入画面并显示在该字段下
   */
  confirm?: boolean | { description?: ReactNode }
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

/** 提交、loading、成功后关闭，以及可选的确认步骤 */
function useFormFlow<S extends AnySchema>({
  open,
  onOpenChange,
  onSubmit,
  confirm,
  description,
  submitText,
  cancelText,
}: Pick<
  ModalFormProps<S>,
  'open' | 'onOpenChange' | 'onSubmit' | 'confirm' | 'description' | 'submitText' | 'cancelText'
>) {
  const { t } = useTranslation()
  const [isOpen, setModalOpen] = useModalState(open, onOpenChange)
  const [submitting, setSubmitting] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // 每次打开都从输入画面开始
  const setOpen = (o: boolean) => {
    setConfirming(false)
    setModalOpen(o)
  }

  const handle = async (values: z.output<S>) => {
    if (confirm && !confirming) {
      setConfirming(true)
      return
    }
    setSubmitting(true)
    // 失败时保持弹窗打开；错误交给 SchemaForm（字段错误显示在字段下，其他错误已由请求层提示）
    try {
      await onSubmit(values)
      setOpen(false)
    } catch (e) {
      // 字段错误需要回到输入画面才能看到（先渲染出输入控件，SchemaForm 再定位到该字段）
      if (confirming && e instanceof ApiError && e.fieldErrors)
        flushSync(() => setConfirming(false))
      throw e
    } finally {
      setSubmitting(false)
    }
  }

  const confirmDescription =
    (typeof confirm === 'object' && confirm.description) ||
    t('form.confirmHint', { action: submitText ?? t('common.ok') })

  return {
    isOpen,
    setOpen,
    submitting,
    handle,
    preview: confirming,
    description: confirming ? confirmDescription : description,
    /** 输入画面开启确认时为「下一步」，确认画面为提交按钮的文字 */
    submitLabel: confirm && !confirming ? t('form.next') : (submitText ?? t('common.ok')),
    /** 确认画面为「返回修改」，否则关闭弹窗 */
    secondary: confirming
      ? { label: t('form.back'), onClick: () => setConfirming(false) }
      : { label: cancelText ?? t('common.cancel'), onClick: () => setOpen(false) },
  }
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
  confirm,
  ...formProps
}: ModalFormProps<S>) {
  const formId = useId()
  const flow = useFormFlow<S>({
    open,
    onOpenChange,
    onSubmit,
    confirm,
    description,
    submitText,
    cancelText,
  })
  const { isOpen, setOpen, submitting, handle } = flow

  return (
    <Dialog open={isOpen} onOpenChange={(o) => !submitting && setOpen(o)}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      {/* 电脑上内容超过窗口高度时，标题与按钮固定，只滚动表单 */}
      <DialogContent className={cn('md:flex md:flex-col md:overflow-hidden', widthClassName)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={flow.description ? undefined : 'sr-only'}>
            {flow.description ?? title}
          </DialogDescription>
        </DialogHeader>
        <div className="md:-mx-6 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-6 md:py-1">
          {isOpen && (
            <SchemaForm {...formProps} id={formId} onSubmit={handle} preview={flow.preview} />
          )}
        </div>
        {/* 手机全屏时按钮固定在底部，左右各占一半 */}
        <DialogFooter className="max-md:sticky max-md:bottom-0 max-md:-mx-4 max-md:mt-auto max-md:-mb-4 max-md:grid max-md:grid-cols-2 max-md:border-t max-md:bg-background max-md:px-4 max-md:pt-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" onClick={flow.secondary.onClick} disabled={submitting}>
            {flow.secondary.label}
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {flow.submitLabel}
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
  confirm,
  ...formProps
}: ModalFormProps<S>) {
  const formId = useId()
  const flow = useFormFlow<S>({
    open,
    onOpenChange,
    onSubmit,
    confirm,
    description,
    submitText,
    cancelText,
  })
  const { isOpen, setOpen, submitting, handle } = flow

  return (
    <Sheet open={isOpen} onOpenChange={(o) => !submitting && setOpen(o)}>
      {trigger && <SheetTrigger asChild>{trigger}</SheetTrigger>}
      <SheetContent className={cn('max-md:w-full', widthClassName)}>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className={flow.description ? undefined : 'sr-only'}>
            {flow.description ?? title}
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4">
          {isOpen && (
            <SchemaForm {...formProps} id={formId} onSubmit={handle} preview={flow.preview} />
          )}
        </div>
        <SheetFooter className="flex-row justify-end">
          <Button variant="outline" onClick={flow.secondary.onClick} disabled={submitting}>
            {flow.secondary.label}
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {flow.submitLabel}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
