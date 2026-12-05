import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { http } from '../core/request'
import type { PageResult } from '../core/types/api'
import type { AppNotification, NotificationQuery } from './types'

export const notificationsApi = {
  list: (query: NotificationQuery) =>
    http.get<PageResult<AppNotification>>('/notifications', query),
  unreadCount: () => http.get<{ count: number }>('/notifications/unread-count'),
  read: (id: string) => http.post<void>(`/notifications/${id}/read`),
  readAll: () => http.post<void>('/notifications/read-all'),
}

export const NOTIFICATION_KEYS = {
  all: ['notifications'] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  list: (q: NotificationQuery) => ['notifications', 'list', q] as const,
}

/** 未读件数：每 60 秒、以及回到画面时刷新 */
const POLL_INTERVAL = 60_000

export function useUnreadNotificationCount() {
  return useQuery({
    queryKey: NOTIFICATION_KEYS.unreadCount,
    queryFn: notificationsApi.unreadCount,
    refetchInterval: POLL_INTERVAL,
    refetchOnWindowFocus: true,
    select: (d) => d.count,
  })
}

export function useNotifications(query: NotificationQuery, enabled = true) {
  return useQuery({
    queryKey: NOTIFICATION_KEYS.list(query),
    queryFn: () => notificationsApi.list(query),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => notificationsApi.read(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTIFICATION_KEYS.all }),
  })
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => notificationsApi.readAll(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTIFICATION_KEYS.all }),
  })
}

/** 打开通知：标为已读，有链接时跳转 */
export function useOpenNotification() {
  const router = useRouter()
  const markRead = useMarkNotificationRead()
  return (n: AppNotification) => {
    if (!n.read) markRead.mutate(n.id)
    // 链接可带查询参数（如 /customers?keyword=x），用 history 直接打开
    if (n.link) router.history.push(n.link)
  }
}
