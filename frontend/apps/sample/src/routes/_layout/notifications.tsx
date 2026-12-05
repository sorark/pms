import { createFileRoute } from '@tanstack/react-router'
import { NotificationsPage, notificationSearchSchema } from '@sorark/raku/system'

/** 通知一览（顶栏铃铛的「查看全部」；手机上点铃铛直接打开），登录即可使用 */
export const Route = createFileRoute('/_layout/notifications')({
  validateSearch: (search: Record<string, unknown>) => notificationSearchSchema.parse(search),
  component: NotificationsPage,
})
