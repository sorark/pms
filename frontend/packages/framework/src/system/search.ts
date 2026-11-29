import { z } from 'zod'
import { USER_STATUSES } from './types'

/** 用户列表的 URL 参数。业务系统的路由：validateSearch: (s) => userSearchSchema.parse(s) */
export const userSearchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  status: z.enum(USER_STATUSES).optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  roleId: z.string().optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
export type UserSearch = z.infer<typeof userSearchSchema>
