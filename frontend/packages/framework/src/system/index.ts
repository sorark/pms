/**
 * 系统管理：用户、角色与权限、部门（后台 raku-system）。
 * 业务系统需提供路由 /system/users、/system/roles、/system/depts，并在菜单中加入 systemMenuItems。
 */
export * from './api'
export * from './change-history'
export * from './components'
export * from './menu'
export * from './password-policy'
export * from './permissions'
export * from './types'
export { AuditLogsPage } from './pages/audit-logs-page'
export { DeptsPage } from './pages/depts-page'
export { RolesPage } from './pages/roles-page'
export { UsersPage } from './pages/users-page'
export {
  auditLogSearchSchema,
  userSearchSchema,
  type AuditLogSearch,
  type UserSearch,
} from './search'
