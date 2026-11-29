import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { AppRoot, NotFoundPage } from '@raku/framework/pages'

// 路由调试面板：设置 VITE_ROUTER_DEVTOOLS=true 开启（默认关闭，避免遮挡页面右下角）
const RouterDevtools =
  import.meta.env.DEV && import.meta.env.VITE_ROUTER_DEVTOOLS === 'true'
    ? lazy(() =>
        import('@tanstack/react-router-devtools').then((m) => ({
          default: m.TanStackRouterDevtools,
        })),
      )
    : () => null

export interface RouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <AppRoot
      devtools={
        <Suspense>
          <RouterDevtools position="bottom-right" />
        </Suspense>
      }
    />
  ),
  notFoundComponent: NotFoundPage,
})
