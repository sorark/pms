import { useNavigate } from '@tanstack/react-router'
import { formatDistanceToNow } from 'date-fns'
import { BellIcon, CheckCheckIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useIsMobile } from '../core/hooks/use-media-query'
import { useLocale } from '../i18n/use-locale'
import { cn } from '../lib/utils'
import { Button } from '../ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import {
  useMarkAllNotificationsRead,
  useNotifications,
  useOpenNotification,
  useUnreadNotificationCount,
} from './notifications'
import type { AppNotification } from './types'

const RECENT = { page: 1, pageSize: 10 }

/** 一条通知：未读带圆点，文字最多两行，下方为操作人与时间 */
export function NotificationItem({
  notification: n,
  onOpen,
  className,
}: {
  notification: AppNotification
  onOpen: (n: AppNotification) => void
  className?: string
}) {
  const { t } = useTranslation()
  const { dateLocale } = useLocale()
  return (
    <button
      type="button"
      data-slot="notification-item"
      data-unread={!n.read || undefined}
      onClick={() => onOpen(n)}
      className={cn(
        'flex w-full items-start gap-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'mt-1.5 size-2 shrink-0 rounded-full',
          n.read ? 'bg-transparent' : 'bg-primary',
        )}
      />
      <span className="min-w-0 flex-1">
        <span className={cn('line-clamp-2 text-sm', !n.read && 'font-medium')}>
          {!n.read && <span className="sr-only">{t('notification.unread')}: </span>}
          {n.title}
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {[
            n.actorName,
            formatDistanceToNow(new Date(n.createdAt), { addSuffix: true, locale: dateLocale }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
    </button>
  )
}

/**
 * 顶栏的通知（铃铛）：未读件数、最近的通知；点击通知标为已读并打开链接。
 * 手机上直接打开 /notifications（业务系统提供路由，页面用 NotificationsPage）。
 */
export function NotificationCenter() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const [open, setOpen] = useState(false)
  const { data: unread = 0 } = useUnreadNotificationCount()
  const { data } = useNotifications(RECENT, open)
  const readAll = useMarkAllNotificationsRead()
  const openNotification = useOpenNotification()
  const label = unread
    ? t('notification.centerUnread', { count: unread })
    : t('notification.center')
  const viewAll = () => {
    setOpen(false)
    void navigate({ to: '/notifications' } as never)
  }

  const bell = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      className="relative"
      onClick={isMobile ? viewAll : undefined}
    >
      <BellIcon />
      {unread > 0 && (
        <span
          aria-hidden
          className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-medium text-white"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Button>
  )
  if (isMobile) return bell

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{bell}</PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
          <h2 className="text-sm font-medium">{t('notification.center')}</h2>
          <div className="flex items-center gap-3">
            {unread > 0 && (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0"
                disabled={readAll.isPending}
                onClick={() => readAll.mutate()}
              >
                <CheckCheckIcon />
                {t('notification.readAll')}
              </Button>
            )}
            <Button variant="link" size="sm" className="h-auto p-0" onClick={viewAll}>
              {t('notification.viewAll')}
            </Button>
          </div>
        </div>
        {data?.list.length ? (
          <ul className="max-h-[60vh] divide-y overflow-y-auto">
            {data.list.map((n) => (
              <li key={n.id}>
                <NotificationItem
                  notification={n}
                  className="px-4 py-3"
                  onOpen={(x) => {
                    setOpen(false)
                    openNotification(x)
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {t('notification.empty')}
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}
