/** 框架系统管理的权限码（与后台 SystemPermissions 一致） */
export const SYSTEM_PERMISSIONS = {
  userView: 'system:user:view',
  userEdit: 'system:user:edit',
  roleView: 'system:role:view',
  roleEdit: 'system:role:edit',
  auditView: 'system:audit:view',
  /** 查看所有人的后台任务（自己提交的任务无需权限） */
  jobView: 'system:job:view',
  /** 取消他人的后台任务 */
  jobEdit: 'system:job:edit',
  /** 查看所有申请（自己提交的、轮到自己承认的无需权限） */
  approvalView: 'system:approval:view',
} as const
