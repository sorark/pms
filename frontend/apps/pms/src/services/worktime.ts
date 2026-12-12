import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { http, isOptimisticLockError, type PageResult } from '@sorark/raku/core'
import { useInvalidateApprovals, type ApprovalRequest } from '@sorark/raku/system'
import { openPdf } from './pdf'
import type {
  OrderWorkActual,
  WorkMonth,
  WorkMonthFormValues,
  WorkMonthQuery,
  WorkMonthRow,
  WorkRemindRequest,
  WorkReopenValues,
} from '@/types/worktime'

export const worktimeApi = {
  /** 作業時間一覧（社員 × 対象月、worktime:view / worktime:approve） */
  list: (query: WorkMonthQuery) => http.get<PageResult<WorkMonthRow>>('/work-months', query),
  /** 自分の作業表（社員が紐付いていないユーザーは 404、画面で案内） */
  mine: (month: string) =>
    http.get<WorkMonth>('/work-months/mine', { month }, { showError: false }),
  ofEmployee: (employeeId: string, month: string) =>
    http.get<WorkMonth>(`/work-months/employees/${employeeId}`, { month }),
  detail: (id: string) => http.get<WorkMonth>(`/work-months/${id}`),
  save: (employeeId: string, month: string, data: WorkMonthFormValues) =>
    http.put<WorkMonth>(`/work-months/employees/${employeeId}?month=${month}`, data),
  /** 提出（承認申請）。まだ保存していない月は version を null に */
  submit: (employeeId: string, month: string, version: number | null) =>
    http.post<ApprovalRequest>(`/work-months/employees/${employeeId}/approval?month=${month}`, {
      version,
    }),
  /** 差し戻し後の再提出（version は申請の版本号） */
  resubmit: (approvalId: string, version: number) =>
    http.put<ApprovalRequest>(`/work-months/approvals/${approvalId}`, { version }),
  /** 承認済みを差し戻す（承認者、理由は本人に通知） */
  reopen: (id: string, data: WorkReopenValues) =>
    http.post<WorkMonth>(`/work-months/${id}/reopen`, data),
  /** 未提出者（差し戻しを含む）に通知・メール。通知した人数を返す */
  remind: (data: WorkRemindRequest) => http.post<{ count: number }>('/work-months/remind', data),
  /** 作業報告書 PDF：受注明細を指定すると顧客宛て（その明細の作業だけ）、省略すると社内用 */
  report: (id: string, orderLineId?: string) =>
    http.blob(`/work-months/${id}/report`, {
      searchParams: orderLineId ? { orderLineId } : undefined,
    }),
  /** 受注の作業実績（order:view と worktime:view / worktime:approve） */
  orderActuals: (orderId: string) =>
    http.get<OrderWorkActual[]>('/work-months/order-actuals', { orderId }),
}

/** 作業報告書 PDF を新しいタブで開く */
export const openWorkReport = (id: string, filename: string, orderLineId?: string) =>
  openPdf(() => worktimeApi.report(id, orderLineId), filename)

const KEY = ['work-months'] as const

export const useWorkMonthList = (query: WorkMonthQuery) =>
  useQuery({
    queryKey: [...KEY, 'list', query],
    queryFn: () => worktimeApi.list(query),
    placeholderData: keepPreviousData,
  })

/** 作業表：employeeId を省略すると自分の分 */
export const useWorkMonth = (month: string, employeeId?: string) =>
  useQuery({
    queryKey: [...KEY, employeeId ?? 'mine', month],
    queryFn: () =>
      employeeId ? worktimeApi.ofEmployee(employeeId, month) : worktimeApi.mine(month),
    retry: false,
  })

export const useOrderWorkActuals = (orderId: string) =>
  useQuery({
    queryKey: [...KEY, 'order-actuals', orderId],
    queryFn: () => worktimeApi.orderActuals(orderId),
  })

export const useWorkMonthDetail = (id: string) =>
  useQuery({ queryKey: [...KEY, 'detail', id], queryFn: () => worktimeApi.detail(id) })

/** 保存・提出・再提出・差し戻し。成功後は作業表と一覧、承認関連を読み直す */
/** 未提出者への通知（一覧から） */
export const useRemindUnsubmitted = () =>
  useMutation({ mutationFn: (data: WorkRemindRequest) => worktimeApi.remind(data) })

export function useWorkMonthActions() {
  const qc = useQueryClient()
  const invalidateApprovals = useInvalidateApprovals()
  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: KEY }), invalidateApprovals()])
  const onError = (e: unknown) => {
    if (isOptimisticLockError(e)) void refresh()
  }
  return {
    save: useMutation({
      mutationFn: (v: { employeeId: string; month: string; data: WorkMonthFormValues }) =>
        worktimeApi.save(v.employeeId, v.month, v.data),
      onSuccess: refresh,
      onError,
    }),
    submit: useMutation({
      mutationFn: (m: WorkMonth) =>
        worktimeApi.submit(m.employeeId, m.month, m.id ? m.version : null),
      onSuccess: refresh,
      onError,
    }),
    resubmit: useMutation({
      mutationFn: (v: { approvalId: string; version: number }) =>
        worktimeApi.resubmit(v.approvalId, v.version),
      onSuccess: refresh,
      onError,
    }),
    reopen: useMutation({
      mutationFn: (v: { id: string; data: WorkReopenValues }) => worktimeApi.reopen(v.id, v.data),
      onSuccess: refresh,
      onError,
    }),
  }
}
