import { z } from 'zod'
import { APPROVAL_STATUSES, JOB_STATUSES, USER_STATUSES } from './types'

/** 用户列表的 URL 参数。业务系统的路由：validateSearch: (s) => userSearchSchema.parse(s) */
export const userSearchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  status: z.enum(USER_STATUSES).optional().catch(undefined),
  roleId: z.string().optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
export type UserSearch = z.infer<typeof userSearchSchema>

/** 操作日志列表的 URL 参数 */
export const auditLogSearchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  success: z.enum(['true', 'false']).optional().catch(undefined),
  from: z.string().optional().catch(undefined),
  to: z.string().optional().catch(undefined),
  targetType: z.string().optional().catch(undefined),
  targetId: z.string().optional().catch(undefined),
})
export type AuditLogSearch = z.infer<typeof auditLogSearchSchema>

/** 后台任务一览的 URL 参数 */
export const jobSearchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  status: z.enum(JOB_STATUSES).optional().catch(undefined),
  all: z.enum(['true']).optional().catch(undefined),
})
export type JobSearch = z.infer<typeof jobSearchSchema>

export const notificationSearchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  unread: z.enum(['true']).optional().catch(undefined),
})
export type NotificationSearch = z.infer<typeof notificationSearchSchema>

/** 承认一览的 URL 参数（/approvals 的 tab：inbox 承認待ち / processed 処理済み / all 全部） */
export const approvalSearchSchema = z.object({
  tab: z.enum(['inbox', 'processed', 'all']).optional().catch(undefined),
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  type: z.string().optional().catch(undefined),
  status: z.enum(APPROVAL_STATUSES).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
})
export type ApprovalSearch = z.infer<typeof approvalSearchSchema>
