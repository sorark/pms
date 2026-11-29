import { useState, type ComponentProps, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../ui/alert-dialog'
import { Button, buttonVariants } from '../ui/button'

interface ConfirmButtonProps extends Omit<ComponentProps<typeof Button>, 'onClick' | 'title'> {
  title?: ReactNode
  description?: ReactNode
  confirmText?: string
  cancelText?: string
  /** 危险操作：确认按钮显示为红色 */
  danger?: boolean
  /** 返回 Promise 时确认按钮显示 loading，完成后关闭 */
  onConfirm: () => unknown | Promise<unknown>
}

/** 二次确认按钮：删除、禁用等不可逆操作 */
export function ConfirmButton({
  title,
  description,
  confirmText,
  cancelText,
  danger,
  onConfirm,
  children,
  ...buttonProps
}: ConfirmButtonProps) {
  const { t } = useTranslation()
  title ??= t('common.confirm')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleConfirm = async () => {
    setLoading(true)
    try {
      await onConfirm()
      setOpen(false)
    } catch {
      /* 错误由请求层提示 */
    } finally {
      setLoading(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(o) => !loading && setOpen(o)}>
      <AlertDialogTrigger asChild>
        <Button {...buttonProps}>{children}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription className={description ? undefined : 'sr-only'}>
            {description ?? title}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>
            {cancelText ?? t('common.cancel')}
          </AlertDialogCancel>
          {/* 不用 AlertDialogAction，避免点击后立即关闭，等待异步完成 */}
          <Button
            className={buttonVariants({ variant: danger ? 'destructive' : 'default' })}
            loading={loading}
            onClick={handleConfirm}
          >
            {confirmText ?? t('common.ok')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
