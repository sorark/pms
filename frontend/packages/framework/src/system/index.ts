/**
 * 系统管理：用户、角色与权限、操作日志、后台任务（后台 raku-system）。
 * 业务系统需提供路由 /system/users、/system/roles、/system/audit-logs、/jobs（后台任务）、/notifications（通知），
 * 并在菜单中加入 systemMenuItems。
 */
export * from './api'
export * from './change-history'
export * from './components'
export * from './job-center'
export * from './jobs'
export * from './menu'
export * from './notification-center'
export * from './notifications'
export * from './password-policy'
export * from './permissions'
export * from './types'
export { AuditLogsPage } from './pages/audit-logs-page'
export { JobsPage } from './pages/jobs-page'
export { NotificationsPage } from './pages/notifications-page'
export { RolesPage } from './pages/roles-page'
export { UsersPage } from './pages/users-page'
export {
  auditLogSearchSchema,
  jobSearchSchema,
  notificationSearchSchema,
  userSearchSchema,
  type AuditLogSearch,
  type JobSearch,
  type NotificationSearch,
  type UserSearch,
} from './search'
