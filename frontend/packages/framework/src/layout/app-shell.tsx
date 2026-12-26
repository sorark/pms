import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { BoxIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollArea } from '../ui/scroll-area'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../ui/sheet'
import { cn } from '../lib/utils'
import { useAppStore } from '../core/stores/app'
import { Header } from './header'
import { LayoutContext, useLayoutConfig, type MenuItem } from './menu'
import { SidebarNav } from './sidebar-nav'

function Logo({ collapsed, icon }: { collapsed?: boolean; icon?: ReactNode }) {
  const { title } = useLayoutConfig()
  return (
    <Link to="/" className="flex h-14 items-center gap-2 border-b px-4 font-semibold">
      {icon ?? <BoxIcon className="size-6 shrink-0 text-primary" />}
      {!collapsed && <span className="truncate">{title}</span>}
    </Link>
  )
}

export interface AppShellProps {
  /** 系统名称（显示在左上角） */
  title: string
  /** 侧边栏菜单，同时用于面包屑 */
  menu: MenuItem[]
  /** 左上角图标，默认为框架图标 */
  logo?: ReactNode
  /**
   * 登录用户的补充信息（如所属部门・职位），显示在右上角的姓名下方与用户菜单中。
   * 框架没有部门等组织数据，由业务系统提供；内容为空时不显示。
   */
  userInfo?: ReactNode
}

/**
 * 后台主布局：侧边栏（可折叠，移动端抽屉）+ 顶栏 + 内容区。
 * 用作受保护路由的布局组件：component: () => <AppShell title=... menu={menu} />
 */
export function AppShell({ title, menu, logo, userInfo }: AppShellProps) {
  const { t } = useTranslation()
  const collapsed = useAppStore((s) => s.sidebarCollapsed)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  // 记录打开菜单时所在的路径：路由切换后自然关闭，无需 effect
  const [openedAt, setOpenedAt] = useState<string | null>(null)
  const mobileOpen = openedAt === pathname
  const setMobileOpen = (open: boolean) => setOpenedAt(open ? pathname : null)

  return (
    <LayoutContext.Provider value={{ title, menu, userInfo }}>
      <div className="flex min-h-svh">
        <aside
          className={cn(
            'sticky top-0 hidden h-svh shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 md:flex',
            collapsed ? 'w-16' : 'w-60',
          )}
        >
          <Logo collapsed={collapsed} icon={logo} />
          {/* min-h-0：否则 flex 子元素的最小高度等于内容高度，菜单变长时撑高整个页面而不是在侧边栏内滚动 */}
          <ScrollArea className="min-h-0 flex-1" data-testid="sidebar-scroll">
            <SidebarNav collapsed={collapsed} />
          </ScrollArea>
        </aside>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-64 gap-0 bg-sidebar p-0">
            <SheetTitle className="sr-only">{t('layout.navMenu')}</SheetTitle>
            <SheetDescription className="sr-only">{t('layout.mainNav')}</SheetDescription>
            <Logo icon={logo} />
            <ScrollArea className="min-h-0 flex-1">
              <SidebarNav />
            </ScrollArea>
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <Header onOpenMobileNav={() => setMobileOpen(true)} />
          <main className="flex-1 p-4 md:p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </LayoutContext.Provider>
  )
}
