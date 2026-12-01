/**
 * 系统管理：用户、角色与权限、部门（后台 raku-system）。
 * 业务系统需提供路由 /system/users、/system/roles、/system/depts、/jobs（后台任务），并在菜单中加入 systemMenuItems。
 */
export * from './api'
export * from './change-history'
export * from './components'
export * from './job-center'
export * from './jobs'
export * from './menu'
export * from './password-policy'
export * from './permissions'
export * from './types'
export { AuditLogsPage } from './pages/audit-logs-page'
export { DeptsPage } from './pages/depts-page'
export { JobsPage } from './pages/jobs-page'
export { RolesPage } from './pages/roles-page'
export { UsersPage } from './pages/users-page'
export {
  auditLogSearchSchema,
  jobSearchSchema,
  userSearchSchema,
  type AuditLogSearch,
  type JobSearch,
  type UserSearch,
} from './search'
