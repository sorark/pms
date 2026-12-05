import { createFileRoute } from '@tanstack/react-router'
import { ApprovalsPage, approvalSearchSchema } from '@sorark/raku/system'

/** 承认（承認待ち / 処理済み / 全部），登录即可使用 */
export const Route = createFileRoute('/_layout/approvals/')({
  validateSearch: (search: Record<string, unknown>) => approvalSearchSchema.parse(search),
  component: ApprovalsPage,
})
