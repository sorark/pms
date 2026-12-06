import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { SetPasswordPage, setPasswordRouteOptions } from '@sorark/raku/pages'

/** 设置密码链接（不需要登录）：管理员发出的邀请・重置链接 */
export const Route = createFileRoute('/set-password')({
  ...setPasswordRouteOptions,
  component: SetPassword,
})

function SetPassword() {
  const { t } = useTranslation()
  const { token } = Route.useSearch()
  return <SetPasswordPage title={t('app.name')} token={token} />
}
