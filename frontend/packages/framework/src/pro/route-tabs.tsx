import { Link, useRouterState } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useAccess } from '../core/hooks/use-access'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'

export interface RouteTab {
  /** 页签对应的路由路径（其下级路径也视为该页签，如详细画面） */
  to: string
  label: ReactNode
  /** 所需权限码，无权限时不显示该页签 */
  permission?: string | string[]
}

/**
 * 路由页签：把几个相关的画面合成一个菜单项时，在各画面的标题上方切换（PageContainer 的 tabs）。
 * 每个页签是一个路由（刷新、书签、通知链接都直接打开该页签），按权限显示；
 * 能看到的页签只有一个时不显示页签栏。菜单项用 match 把其他页签的路径也算作该菜单项。
 *
 * @example
 * // menu: { title: 'menu.receivables', to: '/receivables', match: ['/payments'] }
 * <PageContainer title="売掛金" tabs={<RouteTabs items={[{ to: '/receivables', label: '売掛金' }, { to: '/payments', label: '入金' }]} />}>
 */
export function RouteTabs({ items, className }: { items: RouteTab[]; className?: string }) {
  const can = useAccess()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const visible = items.filter((i) => can(i.permission))
  if (visible.length <= 1) return null
  const active = visible.find((i) => pathname === i.to || pathname.startsWith(`${i.to}/`))?.to
  return (
    <Tabs value={active ?? ''} className={className}>
      {/* 手机上放不下时横向滚动（不显示滚动条，纵向不滚动） */}
      <TabsList className="max-w-full [scrollbar-width:none] justify-start overflow-x-auto overflow-y-hidden">
        {visible.map((i) => (
          <TabsTrigger key={i.to} value={i.to} className="flex-none px-3" asChild>
            <Link to={i.to}>{i.label}</Link>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
