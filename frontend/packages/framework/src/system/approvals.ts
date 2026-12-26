import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ComponentType } from 'react'
import { toast } from 'sonner'
import { http } from '../core/request'
import type { PageResult } from '../core/types/api'
import { tr } from '../i18n/translate'
import { NOTIFICATION_KEYS } from './notifications'
import type { ApprovalDetail, ApprovalQuery, ApprovalRequest, ApprovalTypeInfo } from './types'

/** 一览的种类：承認待ち / 処理済み / 自己的申请 / 全部 */
export type ApprovalListKind = 'inbox' | 'processed' | 'mine' | 'all'

/** 承认人的操作（取下げ为申请人） */
export type ApprovalOperation = 'approve' | 'return' | 'reject' | 'withdraw'

export const approvalsApi = {
  list: (kind: ApprovalListKind, query: ApprovalQuery) =>
    http.get<PageResult<ApprovalRequest>>(
      kind === 'all' ? '/approvals' : `/approvals/${kind}`,
      query,
    ),
  inboxCount: () => http.get<{ count: number }>('/approvals/inbox/count'),
  types: () => http.get<ApprovalTypeInfo[]>('/approvals/types'),
  detail: (id: string) => http.get<ApprovalDetail>(`/approvals/${id}`),
  act: (id: string, operation: ApprovalOperation, body: { version: number; comment?: string }) =>
    http.post<ApprovalDetail>(`/approvals/${id}/${operation}`, body),
}

export const APPROVAL_KEYS = {
  all: ['approvals'] as const,
  inboxCount: ['approvals', 'inbox-count'] as const,
  types: ['approvals', 'types'] as const,
  list: (kind: ApprovalListKind, q: ApprovalQuery) => ['approvals', 'list', kind, q] as const,
  detail: (id: string) => ['approvals', 'detail', id] as const,
}

/** 承認待ちの件数：每 60 秒、以及回到画面时刷新（菜单角标） */
export function useApprovalInboxCount(enabled = true) {
  const { data } = useQuery({
    queryKey: APPROVAL_KEYS.inboxCount,
    enabled,
    queryFn: approvalsApi.inboxCount,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    select: (d) => d.count,
  })
  return data
}

export function useApprovals(kind: ApprovalListKind, query: ApprovalQuery, enabled = true) {
  return useQuery({
    queryKey: APPROVAL_KEYS.list(kind, query),
    queryFn: () => approvalsApi.list(kind, query),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useApprovalTypes() {
  return useQuery({
    queryKey: APPROVAL_KEYS.types,
    queryFn: approvalsApi.types,
    staleTime: 300_000,
  })
}

export function useApprovalDetail(id: string) {
  return useQuery({ queryKey: APPROVAL_KEYS.detail(id), queryFn: () => approvalsApi.detail(id) })
}

/**
 * 申请发生变化后（提交、再申请、承认等）刷新一览、件数与通知。
 * 业务系统的提交、再申请接口成功后也调用。
 */
export function useInvalidateApprovals() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: APPROVAL_KEYS.all }),
      queryClient.invalidateQueries({ queryKey: NOTIFICATION_KEYS.all }),
    ])
}

/** 承认、差し戻し、却下、取下げ。失败（他人已处理等）时也刷新，显示最新状态 */
export function useApprovalOperation(id: string) {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: ({
      operation,
      version,
      comment,
    }: {
      operation: ApprovalOperation
      version: number
      comment?: string
    }) => approvalsApi.act(id, operation, { version, comment: comment?.trim() || undefined }),
    onSuccess: (_, { operation }) => {
      toast.success(tr(`approval.done.${operation}`))
      return invalidate()
    },
    onError: () => invalidate(),
  })
}

/** 申请种类在画面上的显示（业务系统定义，传给 ApprovalDetailPage） */
export interface ApprovalTypeConfig {
  /** 申请内容的显示（如 ChangeDiff 显示变更前后）；省略时按字段列出 payload */
  Detail?: ComponentType<{ detail: ApprovalDetail }>
  /**
   * 差し戻し后「修改再申请」的表单（通常是 ModalForm）。成功后调用 onDone；
   * 省略时申请人只能在详细画面取下げ
   */
  Resubmit?: ComponentType<{
    detail: ApprovalDetail
    open: boolean
    onOpenChange: (open: boolean) => void
    onDone: () => void
  }>
}

export type ApprovalTypes = Record<string, ApprovalTypeConfig>

/** 定义各申请种类的显示：export const approvalTypes = defineApprovalTypes({ 'customer.creditLimit': {...} }) */
export const defineApprovalTypes = <T extends ApprovalTypes>(types: T) => types
