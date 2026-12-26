import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requireAuth } from '@sorark/raku/core'
import { AppShell } from '@sorark/raku/layout'
import { menu } from '@/config/menu'
import { useMyEmployee } from '@/services/me'

/** 无路径布局路由：其下所有页面需要登录，并使用后台布局 */
export const Route = createFileRoute('/_layout')({
  beforeLoad: requireAuth,
  component: Layout,
})

function Layout() {
  const { t } = useTranslation()
  // 右上角的姓名下显示本人的部署・役職（没有关联社員的账号不显示）
  const { data: me } = useMyEmployee()
  const org = [me?.deptName, me?.positionName].filter(Boolean).join(' · ')
  return <AppShell title={t('app.name')} menu={menu} userInfo={org || undefined} />
}
