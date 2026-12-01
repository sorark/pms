import { createFileRoute } from '@tanstack/react-router'
import { JobsPage, jobSearchSchema } from '@sorark/raku/system'

/** 后台任务一览（顶栏任务中心的「查看全部」），登录即可使用 */
export const Route = createFileRoute('/_layout/jobs')({
  validateSearch: (search: Record<string, unknown>) => jobSearchSchema.parse(search),
  component: JobsPage,
})
