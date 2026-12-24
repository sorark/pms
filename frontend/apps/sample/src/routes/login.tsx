import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { LoginPage, loginRouteOptions } from '@sorark/raku/pages'

/** 开发用账号的提示与预填只在本地开发与 mock 演示构建中显示，部署用的正式构建不显示 */
const showDemoAccounts = import.meta.env.DEV || import.meta.env.VITE_ENABLE_MOCK === 'true'

export const Route = createFileRoute('/login')({
  ...loginRouteOptions,
  component: Login,
})

function Login() {
  const { t } = useTranslation()
  const { redirect } = Route.useSearch()
  return (
    <LoginPage
      title={t('app.name')}
      hint={showDemoAccounts ? t('app.demoAccounts') : undefined}
      redirectTo={redirect}
      defaultValues={showDemoAccounts ? { username: 'admin', password: 'admin123' } : undefined}
    />
  )
}
