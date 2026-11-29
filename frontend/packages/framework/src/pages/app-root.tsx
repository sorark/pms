import { Outlet } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useThemeEffect } from '../core/hooks/use-theme'
import { Toaster } from '../ui/sonner'
import { TooltipProvider } from '../ui/tooltip'

/**
 * 根路由组件：主题同步、Tooltip、全局提示（Toaster）。
 * 用法：createRootRouteWithContext<RouterContext>()({ component: () => <AppRoot /> })
 */
export function AppRoot({ devtools }: { devtools?: ReactNode }) {
  useThemeEffect()
  return (
    <TooltipProvider delayDuration={200}>
      <Outlet />
      <Toaster richColors position="top-center" />
      {devtools}
    </TooltipProvider>
  )
}
