import type { ReactNode } from 'react'
import { cn } from '../lib/utils'

interface PageContainerProps {
  title?: ReactNode
  description?: ReactNode
  /** 右上角操作区 */
  extra?: ReactNode
  children: ReactNode
  className?: string
}

/** 页面容器：统一页面标题、说明、操作区和间距 */
export function PageContainer({
  title,
  description,
  extra,
  children,
  className,
}: PageContainerProps) {
  return (
    <div className={cn('space-y-3 sm:space-y-4', className)}>
      {(title || extra) && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            {title && <h1 className="text-xl font-semibold tracking-tight">{title}</h1>}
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
