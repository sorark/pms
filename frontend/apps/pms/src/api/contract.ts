import type {
  AssertEqual,
  CurrentUser,
  FileInfo,
  LoginResult,
  MoneySettings,
} from '@sorark/raku/core'
import type {
  AppNotification,
  AuditChange,
  AuditLog,
  Job,
  PasswordLinkInfo,
  PasswordLinkResponse,
  PasswordPolicy,
  PermissionGroup,
  RecentJobs,
  Role,
  SysUser,
  UserOption,
} from '@sorark/raku/system'
import type { Schemas } from '.'

// 编译期检查：框架约定的接口结构与本系统后台（OpenAPI）一致，后台或框架改动后这里会报错
export const _frameworkContract: [
  AssertEqual<CurrentUser, Schemas['CurrentUser']>,
  AssertEqual<LoginResult, Schemas['LoginResponse']>,
  AssertEqual<SysUser, Schemas['UserResponse']>,
  AssertEqual<Role, Schemas['RoleResponse']>,
  AssertEqual<PermissionGroup, Schemas['PermissionGroupResponse']>,
  AssertEqual<AuditLog, Schemas['AuditLogResponse']>,
  AssertEqual<AuditChange, Schemas['AuditChangeResponse']>,
  AssertEqual<FileInfo, Schemas['FileResponse']>,
  AssertEqual<PasswordPolicy, Schemas['PasswordPolicyResponse']>,
  AssertEqual<PasswordLinkResponse, Schemas['PasswordLinkResponse']>,
  AssertEqual<PasswordLinkInfo, Schemas['PasswordLinkInfo']>,
  AssertEqual<MoneySettings, Schemas['MoneySettings']>,
  AssertEqual<UserOption, Schemas['UserOption']>,
  AssertEqual<Job, Schemas['JobResponse']>,
  AssertEqual<RecentJobs, Schemas['RecentJobs']>,
  AssertEqual<AppNotification, Schemas['NotificationResponse']>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true]
