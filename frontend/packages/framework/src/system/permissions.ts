/** 框架系统管理的权限码（与后台 SystemPermissions 一致） */
export const SYSTEM_PERMISSIONS = {
  userView: 'system:user:view',
  userEdit: 'system:user:edit',
  roleView: 'system:role:view',
  roleEdit: 'system:role:edit',
  deptView: 'system:dept:view',
  deptEdit: 'system:dept:edit',
  auditView: 'system:audit:view',
} as const
