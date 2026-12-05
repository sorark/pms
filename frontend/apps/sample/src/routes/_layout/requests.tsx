import { createFileRoute } from '@tanstack/react-router'
import { MyRequestsPage, approvalSearchSchema } from '@sorark/raku/system'

/** 自己提交的申请，登录即可使用 */
export const Route = createFileRoute('/_layout/requests')({
  validateSearch: (search: Record<string, unknown>) => approvalSearchSchema.parse(search),
  component: MyRequestsPage,
})
