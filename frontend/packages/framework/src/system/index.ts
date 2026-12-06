/**
 * 系统管理：用户、角色与权限、操作日志、后台任务、通知、承认（后台 raku-system）。
 * 业务系统需提供路由 /system/users、/system/roles、/system/audit-logs、/jobs（后台任务）、/notifications（通知），
 * 并在菜单中加入 systemMenuItems。使用承认时再提供 /approvals、/approvals/$id、/requests 并加入 approvalMenuItems。
 */
export * from './ai-report'
export * from './ai-report-api'
export * from './api'
export * from './approval-components'
export * from './approval-list'
export * from './approval-menu'
export * from './approvals'
export * from './change-history'
export * from './components'
export * from './job-center'
export * from './jobs'
export * from './menu'
export * from './notification-center'
export * from './notifications'
export * from './password-link-dialog'
export * from './password-policy'
export * from './permissions'
export * from './types'
export { ApprovalDetailPage } from './pages/approval-detail-page'
export { ApprovalsPage } from './pages/approvals-page'
export { AuditLogsPage } from './pages/audit-logs-page'
export { JobsPage } from './pages/jobs-page'
export { MyRequestsPage } from './pages/my-requests-page'
export { NotificationsPage } from './pages/notifications-page'
export { RolesPage, type RolesPageProps } from './pages/roles-page'
export { UsersPage } from './pages/users-page'
export {
  approvalSearchSchema,
  auditLogSearchSchema,
  jobSearchSchema,
  notificationSearchSchema,
  userSearchSchema,
  type ApprovalSearch,
  type AuditLogSearch,
  type JobSearch,
  type NotificationSearch,
  type UserSearch,
} from './search'
