import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requireAuth, useAuthStore } from '@sorark/raku/core'
import { AppShell } from '@sorark/raku/layout'
import { menu } from '@/config/menu'

/** 无路径布局路由：其下所有页面需要登录，并使用后台布局 */
export const Route = createFileRoute('/_layout')({
  beforeLoad: requireAuth,
  component: Layout,
})

function Layout() {
  const { t } = useTranslation()
  // 姓名下方的补充信息（示例：角色代码；实际系统中显示部门・职位等）
  const roles = useAuthStore((s) => s.user?.roles.join(', '))
  return <AppShell title={t('app.name')} menu={menu} userInfo={roles || undefined} />
}
