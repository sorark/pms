import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BoxIcon, CircleAlertIcon, CircleCheckIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDateTime } from '../core/datetime'
import { ApiError } from '../core/request'
import { LanguageSwitcher } from '../layout/language-switcher'
import { SchemaForm } from '../pro/schema-form'
import { passwordLinkApi } from '../system/api'
import { usePasswordPolicy } from '../system/password-policy'
import { passwordSetSchema } from '../system/types'
import { Button } from '../ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card'
import { Skeleton } from '../ui/skeleton'

/**
 * /set-password 路由的配置（不需要登录，不要放在 _layout 下），业务系统直接展开使用：
 * @example createFileRoute('/set-password')({ ...setPasswordRouteOptions, component: SetPassword })
 */
export const setPasswordRouteOptions = {
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    token: typeof search.token === 'string' ? search.token : undefined,
  }),
}

export interface SetPasswordPageProps {
  /** 系统名称 */
  title: string
  logo?: ReactNode
  /** 链接中的令牌（?token=） */
  token?: string
}

/**
 * 设置密码页面：打开管理员发出的设置密码链接（新建用户的邀请、重置密码），由本人设置密码。
 * 链接只能使用一次；无效、已使用、已过期时显示原因。
 */
export function SetPasswordPage({ title, logo, token }: SetPasswordPageProps) {
  const { t } = useTranslation()
  const { data: policy } = usePasswordPolicy()
  const info = useQuery({
    queryKey: ['password-link', token],
    queryFn: () => passwordLinkApi.verify(token!),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  })
  const submit = useMutation({
    mutationFn: (password: string) => passwordLinkApi.setPassword(token!, password),
  })

  const toLogin = (
    <Button asChild className="w-full">
      <Link to="/login">{t('auth.setPassword.toLogin')}</Link>
    </Button>
  )
  // 令牌缺失时只显示「无法使用」
  const error = !token
    ? ''
    : info.error instanceof ApiError
      ? info.error.message
      : info.error
        ? t('errors.network')
        : null

  let body: ReactNode
  if (submit.isSuccess) {
    body = (
      <div className="space-y-4 text-center" role="status">
        <div className="space-y-2">
          <CircleCheckIcon className="mx-auto size-8 text-success" />
          <p className="text-sm">{t('auth.setPassword.success')}</p>
        </div>
        {toLogin}
      </div>
    )
  } else if (error !== null) {
    body = (
      <div className="space-y-4 text-center" role="alert">
        <div className="space-y-2">
          <CircleAlertIcon className="mx-auto size-8 text-destructive" />
          <p className="font-medium">{t('auth.setPassword.invalid')}</p>
          {error && <p className="text-sm text-muted-foreground">{error}</p>}
        </div>
        {toLogin}
      </div>
    )
  } else if (!info.data) {
    body = <Skeleton className="h-40" />
  } else {
    body = (
      <div className="space-y-4">
        {/* 本人确认：要设置密码的账号 */}
        <dl
          className="rounded-md border bg-muted/50 px-3 py-2 text-sm"
          data-testid="set-password-account"
        >
          <dt className="text-xs text-muted-foreground">{t('auth.setPassword.account')}</dt>
          <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium">{info.data.username}</span>
            <span className="text-muted-foreground">{info.data.name}</span>
          </dd>
        </dl>
        <SchemaForm
          schema={passwordSetSchema}
          requiredMark={false}
          defaultValues={{ password: '', confirm: '' }}
          fields={[
            {
              name: 'password',
              label: t('system.password.new'),
              type: 'password',
              description: policy
                ? t('auth.setPassword.rule', { count: policy.minLength })
                : undefined,
            },
            {
              name: 'confirm',
              label: t('system.password.confirm'),
              type: 'password',
            },
          ]}
          onSubmit={(v) => submit.mutateAsync(v.password)}
          footer={(form) => (
            <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>
              {t('auth.setPassword.submit')}
            </Button>
          )}
        />
        <p className="text-center text-xs text-muted-foreground">
          {t('auth.setPassword.expires', { expiresAt: formatDateTime(info.data.expiresAt) })}
        </p>
      </div>
    )
  }

  // 标题与登录页相同（系统名称）；说明只在输入画面显示用途
  const hint = info.data && !submit.isSuccess && error === null ? info.data.purpose : null

  return (
    <div className="relative flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <div className="absolute top-4 right-4">
        <LanguageSwitcher showLabel />
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          {logo ?? <BoxIcon className="mx-auto size-10 text-primary" />}
          <CardTitle className="text-xl">{title}</CardTitle>
          {hint && <CardDescription>{t(`auth.setPassword.${hint}Hint`)}</CardDescription>}
        </CardHeader>
        <CardContent>{body}</CardContent>
      </Card>
    </div>
  )
}
