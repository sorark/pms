import { useCanGoBack, useRouter } from '@tanstack/react-router'
import { ArrowLeftIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '../lib/utils'
import { Button } from '../ui/button'

interface PageContainerProps {
  title?: ReactNode
  description?: ReactNode
  /** 右上角操作区 */
  extra?: ReactNode
  /**
   * 标题前显示「返回」按钮（详细、编辑等下级页面）。有浏览历史时返回上一页（保留一览的筛选条件），
   * 直接打开（如通知中的链接）时跳转到这里指定的路径
   */
  back?: string
  /** 标题上方的页签（RouteTabs：几个画面合成一个菜单项时切换） */
  tabs?: ReactNode
  children: ReactNode
  className?: string
}

/** 页面容器：统一页面标题、说明、操作区和间距 */
export function PageContainer({
  title,
  description,
  extra,
  back,
  tabs,
  children,
  className,
}: PageContainerProps) {
  return (
    <div className={cn('space-y-3 sm:space-y-4', className)}>
      {tabs}
      {(title || extra) && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            {title && (
              <div className="flex items-center gap-1">
                {back && <BackButton to={back} />}
                <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
              </div>
            )}
            {/* 手机上隐藏说明，节省首屏空间 */}
            {description && (
              <p className="hidden text-sm text-muted-foreground sm:block">{description}</p>
            )}
          </div>
          {extra && <div className="flex items-center gap-2">{extra}</div>}
        </div>
      )}
      {children}
    </div>
  )
}

function BackButton({ to }: { to: string }) {
  const { t } = useTranslation()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="-ml-2"
      aria-label={t('common.back')}
      title={t('common.back')}
      onClick={() => (canGoBack ? router.history.back() : void router.navigate({ to }))}
    >
      <ArrowLeftIcon />
    </Button>
  )
}
