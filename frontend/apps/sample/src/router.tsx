import { createRouter } from '@tanstack/react-router'
import { queryClient } from '@raku/framework/core'
import { setUnauthorizedHandler } from '@raku/framework/core'
import { routeTree } from '@/routeTree.gen'

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent',
  scrollRestoration: true,
})

// 接口返回 401：清缓存并用路由跳转到登录页（无整页刷新）
setUnauthorizedHandler(() => {
  queryClient.clear()
  const { pathname, href } = router.state.location
  if (pathname !== '/login') router.navigate({ to: '/login', search: { redirect: href } })
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
