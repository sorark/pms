import { FileTextIcon, InboxIcon } from 'lucide-react'
import type { MenuItem } from '../layout/menu'
import { useApprovalInboxCount } from './approvals'

export type ApprovalMenuKey = 'approval.menu.inbox' | 'approval.menu.mine'

/**
 * 承认菜单（登录即可使用）。业务系统在 config/menu.ts 中加入，并提供路由：
 * /approvals（ApprovalsPage）、/approvals/$id（ApprovalDetailPage）、/requests（MyRequestsPage）
 */
export const approvalMenuItems: MenuItem<ApprovalMenuKey>[] = [
  { title: 'approval.menu.inbox', to: '/approvals', icon: InboxIcon, badge: useApprovalInboxCount },
  { title: 'approval.menu.mine', to: '/requests', icon: FileTextIcon },
]
