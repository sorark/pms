import { redirect, useNavigate } from '@tanstack/react-router'
import { BoxIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { authApi } from '../core/auth-api'
import { ApiError } from '../core/request'
import { getAuth, useAuthStore } from '../core/stores/auth'
import { tr, zodMsg } from '../i18n/translate'
import { LanguageSwitcher } from '../layout/language-switcher'
import { SchemaForm } from '../pro/schema-form'
import { Button } from '../ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card'

const usernameRequired = zodMsg('validation.input', () => ({ label: tr('auth.username') }))

const loginSchema = z.object({
  username: z.string().trim().min(1, usernameRequired),
  password: z.string().min(6, zodMsg('validation.passwordMin', { count: 6 })),
})

/** 只允许站内跳转，防止开放重定向 */
export const safeRedirect = (to?: string) =>
  to?.startsWith('/') && !to.startsWith('//') ? to : '/'

/**
 * /login 路由的配置，业务系统直接展开使用：
 * @example createFileRoute('/login')({ ...loginRouteOptions, component: () => <LoginPage title=... /> })
 */
export const loginRouteOptions = {
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  beforeLoad: ({ search }: { search: { redirect?: string } }) => {
    if (getAuth().token) throw redirect({ href: safeRedirect(search.redirect) })
  },
}

export interface LoginPageProps {
  /** 系统名称 */
  title: string
  /** 标题下方的说明，如演示账号 */
  hint?: ReactNode
  logo?: ReactNode
  /** 登录后跳转的地址（来自 ?redirect=） */
  redirectTo?: string
  defaultValues?: { username?: string; password?: string }
}

export function LoginPage({ title, hint, logo, redirectTo, defaultValues }: LoginPageProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const setAuth = useAuthStore((s) => s.setAuth)

  const onSubmit = async (values: z.infer<typeof loginSchema>) => {
    try {
      const { token, user } = await authApi.login(values)
      setAuth(token, user)
      toast.success(t('auth.welcome', { name: user.name }))
      navigate({ href: safeRedirect(redirectTo) })
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : t('errors.loginFailed'))
    }
  }

  return (
    <div className="relative flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <div className="absolute top-4 right-4">
        <LanguageSwitcher showLabel />
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          {logo ?? <BoxIcon className="mx-auto size-10 text-primary" />}
          <CardTitle className="text-xl">{title}</CardTitle>
          {hint && <CardDescription>{hint}</CardDescription>}
        </CardHeader>
        <CardContent>
          <SchemaForm
            schema={loginSchema}
            requiredMark={false}
            autoFocus
            defaultValues={defaultValues}
            fields={[
              { name: 'username', label: t('auth.username') },
              { name: 'password', label: t('auth.password'), type: 'password' },
            ]}
            onSubmit={onSubmit}
            footer={(form) => (
              <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>
                {t('auth.login')}
              </Button>
            )}
          />
        </CardContent>
      </Card>
    </div>
  )
}
