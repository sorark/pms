import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Button } from '../ui/button'

function ErrorPage({
  code,
  message,
  fullScreen,
}: {
  code: string
  message: string
  fullScreen?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div
      className={
        fullScreen
          ? 'flex min-h-svh flex-col items-center justify-center gap-3 text-center'
          : 'flex min-h-[60svh] flex-col items-center justify-center gap-3 text-center'
      }
    >
      <div className="text-6xl font-bold text-muted-foreground">{code}</div>
      <p className="text-muted-foreground">{message}</p>
      <Button asChild>
        <Link to="/">{t('common.backHome')}</Link>
      </Button>
    </div>
  )
}

/** 404：根路由的 notFoundComponent */
export function NotFoundPage() {
  const { t } = useTranslation()
  return <ErrorPage code="404" message={t('errors.notFound')} />
}

/** 403：requirePermission 校验失败时跳转到 /403 */
export function ForbiddenPage() {
  const { t } = useTranslation()
  return <ErrorPage code="403" message={t('errors.forbidden')} fullScreen />
}
