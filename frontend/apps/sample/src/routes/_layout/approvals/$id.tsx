import { createFileRoute } from '@tanstack/react-router'
import { ApprovalDetailPage } from '@sorark/raku/system'
import { approvalTypes } from '@/config/approval-types'

/** 申请详细：承認・差し戻し・却下、取下げ・再申請（各申请种类的显示见 config/approval-types） */
export const Route = createFileRoute('/_layout/approvals/$id')({
  component: () => <ApprovalDetailPage types={approvalTypes} />,
})
