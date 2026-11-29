import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { LoginPage, loginRouteOptions } from '@raku/framework/pages'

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
      hint={t('app.demoAccounts')}
      redirectTo={redirect}
      defaultValues={{ username: 'admin', password: 'admin123' }}
    />
  )
}
