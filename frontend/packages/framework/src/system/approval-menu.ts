import { FileTextIcon, InboxIcon } from 'lucide-react'
import type { MenuItem } from '../layout/menu'
import { useApprovalInboxCount } from './approvals'

export type ApprovalMenuKey = 'approval.menu.inbox' | 'approval.menu.mine'

/**
 * 承认菜单（登录即可使用）。业务系统在 config/menu.ts 中加入，并提供路由：
 * /approvals（ApprovalsPage）、/approvals/$id（ApprovalDetailPage）、/requests（MyRequestsPage）
 */
export const approvalMenuItems: MenuItem<ApprovalMenuKey>[] = createApprovalMenuItems()

/**
 * 承认菜单。`approverPermissions` 为各申请种类承认步骤所需的权限：指定时「待我承认」只对有其中任一权限的人显示
 * （「我的申请」照常对全员显示）。承认人按用户指定（`ApprovalStepDef.users`）的申请，被指定的人也要有其中的权限。
 */
export function createApprovalMenuItems(
  options: { approverPermissions?: string[] } = {},
): MenuItem<ApprovalMenuKey>[] {
  return [
    {
      title: 'approval.menu.inbox',
      to: '/approvals',
      icon: InboxIcon,
      badge: useApprovalInboxCount,
      anyPermission: options.approverPermissions,
    },
    { title: 'approval.menu.mine', to: '/requests', icon: FileTextIcon },
  ]
}
