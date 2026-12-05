import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import { useInvalidateApprovals, type ApprovalRequest } from '@sorark/raku/system'
import type { CreditLimitApplyRequest, CreditLimitResubmitRequest } from '@/types/credit-limit'

/** 信用額度変更申請：提交与再申请（承认、差し戻し等由框架的 /api/approvals） */
export const creditLimitApi = {
  apply: (data: CreditLimitApplyRequest) =>
    http.post<ApprovalRequest>('/credit-limit-requests', data),
  resubmit: (id: string, data: CreditLimitResubmitRequest) =>
    http.put<ApprovalRequest>(`/credit-limit-requests/${id}`, data),
}

export function useApplyCreditLimit() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: creditLimitApi.apply,
    onSuccess: () => {
      toast.success(tr('creditLimit.applied'))
      return invalidate()
    },
  })
}

export function useResubmitCreditLimit() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: CreditLimitResubmitRequest }) =>
      creditLimitApi.resubmit(id, data),
    onSuccess: () => {
      toast.success(tr('approval.resubmitted'))
      return invalidate()
    },
  })
}
