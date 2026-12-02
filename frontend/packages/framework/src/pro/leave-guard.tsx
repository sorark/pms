import { useBlocker } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog'

/**
 * 有未保存的修改时，离开页面（点菜单、链接、浏览器返回）前确认；关闭或刷新浏览器标签页时显示浏览器自带的确认。
 * 一般不直接用，SchemaForm 设置 confirmLeave 即可。保存成功后的页面跳转请在 onSubmit 中进行（提交中不拦截）
 */
export function LeaveGuard({ when }: { when: boolean }) {
  const { t } = useTranslation()
  // 拦截判断时取最新值（提交中跳转时 when 已变为 false）
  const whenRef = useRef(when)
  useEffect(() => {
    whenRef.current = when
  }, [when])
  const blocker = useBlocker({
    // 同一页面只改查询参数（如切换标签页）时不拦截
    shouldBlockFn: ({ current, next }) => whenRef.current && current.pathname !== next.pathname,
    enableBeforeUnload: () => whenRef.current,
    withResolver: true,
  })
  return (
    <AlertDialog
      open={blocker.status === 'blocked'}
      onOpenChange={(open) => !open && blocker.reset?.()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('form.leaveTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('form.leaveDescription')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => blocker.reset?.()}>{t('form.stay')}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => blocker.proceed?.()}>
            {t('form.leave')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
