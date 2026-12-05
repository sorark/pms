import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import { useApprovals, useInvalidateApprovals, type ApprovalRequest } from '@sorark/raku/system'
import type { BankAccountChangeValues } from '@/types/bank-account'
import type { ProfileChangeValues } from '@/types/employee'

/** 本人の社員情報変更申請の種類（后台 ProfileChangeApproval / BankAccountChangeApproval） */
export const CHANGE_REQUEST_TYPES = {
  profile: 'employee.profile',
  bankAccount: 'employee.bankAccount',
} as const
export type ChangeRequestKind = keyof typeof CHANGE_REQUEST_TYPES

type Values = { profile: ProfileChangeValues; bankAccount: BankAccountChangeValues }

const PATHS: Record<ChangeRequestKind, string> = {
  profile: '/me/profile-requests',
  bankAccount: '/me/bank-account-requests',
}

/** 提交与差し戻し后的再申请（承认、差し戻し等由框架的 /api/approvals） */
export const changeRequestApi = {
  submit: <K extends ChangeRequestKind>(kind: K, data: Values[K]) =>
    http.post<ApprovalRequest>(PATHS[kind], data),
  resubmit: <K extends ChangeRequestKind>(kind: K, id: string, version: number, data: Values[K]) =>
    http.put<ApprovalRequest>(`${PATHS[kind]}/${id}`, data, { searchParams: { version } }),
}

export function useSubmitChangeRequest<K extends ChangeRequestKind>(kind: K) {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: (data: Values[K]) => changeRequestApi.submit(kind, data),
    onSuccess: () => {
      toast.success(tr('me.requested'))
      return invalidate()
    },
  })
}

export function useResubmitChangeRequest<K extends ChangeRequestKind>(kind: K) {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: ({ id, version, data }: { id: string; version: number; data: Values[K] }) =>
      changeRequestApi.resubmit(kind, id, version, data),
    onSuccess: () => {
      toast.success(tr('approval.resubmitted'))
      return invalidate()
    },
  })
}

/** 本人の最新の申請のうち、進行中（承認中・差し戻し中）のもの。同じ種類は 1 件しか申請できない */
export function useActiveChangeRequest(kind: ChangeRequestKind) {
  const { data } = useApprovals('mine', {
    type: CHANGE_REQUEST_TYPES[kind],
    page: 1,
    pageSize: 1,
  })
  const latest = data?.list[0]
  return latest && (latest.status === 'pending' || latest.status === 'returned')
    ? latest
    : undefined
}
