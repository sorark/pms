import { useNavigate, useSearch } from '@tanstack/react-router'
import { CheckCheckIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PageContainer } from '../../pro/page-container'
import { Button } from '../../ui/button'
import { Label } from '../../ui/label'
import { Switch } from '../../ui/switch'
import { NotificationItem } from '../notification-center'
import {
  useMarkAllNotificationsRead,
  useNotifications,
  useOpenNotification,
  useUnreadNotificationCount,
} from '../notifications'
import type { NotificationSearch } from '../search'

/**
 * 通知一览（路由 /notifications，登录即可使用）：自己的通知，可只看未读、全部标为已读。
 * 业务系统的路由：validateSearch: (s) => notificationSearchSchema.parse(s)，component: NotificationsPage
 */
export function NotificationsPage() {
  const { t } = useTranslation()
  const search = useSearch({ strict: false }) as NotificationSearch
  const navigate = useNavigate()
  const { page = 1, pageSize = 20 } = search
  const unreadOnly = search.unread === 'true'
  const { data, isFetching } = useNotifications({ page, pageSize, unread: unreadOnly || undefined })
  const { data: unread = 0 } = useUnreadNotificationCount()
  const readAll = useMarkAllNotificationsRead()
  const openNotification = useOpenNotification()
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize))

  const setSearch = (patch: Partial<NotificationSearch>) =>
    navigate({
      to: '.',
      search: ((prev: NotificationSearch) => ({ ...prev, ...patch })) as never,
      replace: true,
    })

  return (
    <PageContainer
      title={t('notification.page.title')}
      description={t('notification.page.description')}
      extra={
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch
              id="notifications-unread"
              checked={unreadOnly}
              onCheckedChange={(v) =>
                setSearch({ unread: v ? 'true' : undefined, page: undefined })
              }
            />
            <Label htmlFor="notifications-unread">{t('notification.page.unreadOnly')}</Label>
          </div>
          <Button
            variant="outline"
            disabled={!unread}
            loading={readAll.isPending}
            onClick={() => readAll.mutate()}
          >
            <CheckCheckIcon />
            {t('notification.readAll')}
          </Button>
        </div>
      }
    >
      <div className="rounded-lg border bg-card" aria-busy={isFetching}>
        {data?.list.length ? (
          <ul className="divide-y">
            {data.list.map((n) => (
              <li key={n.id}>
                <NotificationItem
                  notification={n}
                  className="px-4 py-3"
                  onOpen={openNotification}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">
            {isFetching && !data ? t('combobox.loading') : t('notification.empty')}
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>{t('table.total', { total: data?.total ?? 0 })}</span>
        {pages > 1 && (
          <div className="flex items-center gap-2">
            <span>{t('table.pageOf', { page, pageCount: pages })}</span>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t('table.prevPage')}
              disabled={page <= 1}
              onClick={() => setSearch({ page: page - 1 })}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t('table.nextPage')}
              disabled={page >= pages}
              onClick={() => setSearch({ page: page + 1 })}
            >
              <ChevronRightIcon />
            </Button>
          </div>
        )}
      </div>
    </PageContainer>
  )
}
