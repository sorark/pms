import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, isOptimisticLockError, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import { useInvalidateApprovals, type ApprovalRequest } from '@sorark/raku/system'
import type { Expense, ExpenseFormValues, ExpenseQuery, ExpenseReturnValues } from '@/types/expense'

export const expensesApi = {
  /** 一覧（参照権限がない人は自分の分だけ。mine=true で自分の分だけ） */
  list: (query: ExpenseQuery) => http.get<PageResult<Expense>>('/expenses', query),
  /** 不存在（已删除、链接错误）时由画面显示提示，不弹出错误 */
  detail: (id: string) => http.get<Expense>(`/expenses/${id}`, undefined, { showError: false }),
  create: (data: ExpenseFormValues) => http.post<Expense>('/expenses', data),
  update: (id: string, data: ExpenseFormValues) => http.put<Expense>(`/expenses/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/expenses/${id}`, { searchParams: { version } }),
  /** 承認申請（本人）。承認・差し戻し等は框架の /approvals */
  submit: (id: string, version: number) =>
    http.post<ApprovalRequest>(`/expenses/${id}/approval`, { version }),
  /** 差し戻し後、修正して再申請（version は申請の版本号） */
  resubmit: (approvalId: string, version: number) =>
    http.put<ApprovalRequest>(`/expenses/approvals/${approvalId}`, { version }),
  /** 経理の確認（承認済み → 確認済み） */
  confirm: (id: string, version: number) =>
    http.post<Expense>(`/expenses/${id}/confirm`, { version }),
  /** 経理の差し戻し（承認済み → 未申請、理由を本人に通知） */
  returnToApplicant: (id: string, data: ExpenseReturnValues) =>
    http.post<Expense>(`/expenses/${id}/return`, data),
}

export const expenseHooks = createCrudHooks('expenses', expensesApi)

/** 申請・再申請・経理の確認・差し戻し。経費精算と承認一覧を読み直す */
export function useExpenseActions() {
  const qc = useQueryClient()
  const invalidateApprovals = useInvalidateApprovals()
  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: expenseHooks.keys.all }), invalidateApprovals()])
  const onError = (e: unknown) => {
    if (isOptimisticLockError(e)) void refresh()
  }
  return {
    submit: useMutation({
      mutationFn: (e: Pick<Expense, 'id' | 'version'>) => expensesApi.submit(e.id, e.version),
      onSuccess: () => {
        toast.success(tr('expense.submitted'))
        return refresh()
      },
      onError,
    }),
    resubmit: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        expensesApi.resubmit(id, version),
      onSuccess: () => {
        toast.success(tr('approval.resubmitted'))
        return refresh()
      },
      onError,
    }),
    confirm: useMutation({
      mutationFn: (e: Pick<Expense, 'id' | 'version'>) => expensesApi.confirm(e.id, e.version),
      onSuccess: () => {
        toast.success(tr('expense.confirmed'))
        return refresh()
      },
      onError,
    }),
    returnToApplicant: useMutation({
      mutationFn: (v: { id: string; data: ExpenseReturnValues }) =>
        expensesApi.returnToApplicant(v.id, v.data),
      onSuccess: () => {
        toast.success(tr('expense.returned'))
        return refresh()
      },
      onError,
    }),
  }
}
