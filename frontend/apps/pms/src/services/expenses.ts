import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, isOptimisticLockError, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import { useInvalidateApprovals, type ApprovalRequest } from '@sorark/raku/system'
import type {
  Expense,
  ExpenseFormValues,
  ExpensePayValues,
  ExpenseQuery,
  ExpenseReturnValues,
} from '@/types/expense'
import type { TravelFormValues, TravelRule, TravelRuleFormValues } from '@/types/travel-expense'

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
  /** 支払の登録（経理確認済み → 支払済み、本人に支払日を通知） */
  pay: (data: ExpensePayValues) => http.post<{ count: number }>('/expenses/pay', data),
  /** 支払の取消（支払済み → 経理確認済み） */
  cancelPayment: (id: string, version: number) =>
    http.post<Expense>(`/expenses/${id}/cancel-payment`, { version }),
  /** 全銀データ（同じ支払日の支払済み、申請者ごとに合計） */
  zengin: (ids: string[]) =>
    http.blob('/expenses/zengin', {
      searchParams: new URLSearchParams(ids.map((id) => ['ids', id])),
    }),
}

/** 全銀データをダウンロードする（ファイル名は支払日） */
export async function downloadExpenseZengin(claims: Pick<Expense, 'id' | 'paidOn'>[]) {
  const blob = await expensesApi.zengin(claims.map((c) => c.id))
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `zengin-${(claims[0].paidOn ?? '').replaceAll('-', '')}.txt`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const expenseHooks = createCrudHooks('expenses', expensesApi)

/** 旅費交通費精算：新規・修正だけ専用の API（それ以外は経費精算と共通。query key も共通にして一緒に読み直す） */
export const travelExpensesApi = {
  ...expensesApi,
  create: (data: TravelFormValues) => http.post<Expense>('/expenses/travel', data),
  update: (id: string, data: TravelFormValues) => http.put<Expense>(`/expenses/travel/${id}`, data),
}
export const travelExpenseHooks = createCrudHooks('expenses', travelExpensesApi)

/** 旅費規程（参照はログインのみ、登録・修正・削除は expense:pay） */
export const travelRulesApi = {
  list: () => http.get<TravelRule[]>('/travel-rules'),
  create: (data: TravelRuleFormValues) => http.post<TravelRule>('/travel-rules', data),
  update: (id: string, data: TravelRuleFormValues) =>
    http.put<TravelRule>(`/travel-rules/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/travel-rules/${id}`, { searchParams: { version } }),
}

const RULES_KEY = ['travel-rules'] as const

export const useTravelRules = () => useQuery({ queryKey: RULES_KEY, queryFn: travelRulesApi.list })

/** 旅費規程の登録・修正・削除。成功したら一覧を読み直す */
export function useTravelRuleWrites() {
  const qc = useQueryClient()
  const ok =
    (message: 'common.createSuccess' | 'common.saveSuccess' | 'common.deleteSuccess') => () => {
      toast.success(tr(message))
      return qc.invalidateQueries({ queryKey: RULES_KEY })
    }
  const onError = (e: unknown) => {
    if (isOptimisticLockError(e)) void qc.invalidateQueries({ queryKey: RULES_KEY })
  }
  return {
    create: useMutation({
      mutationFn: travelRulesApi.create,
      onSuccess: ok('common.createSuccess'),
    }),
    update: useMutation({
      mutationFn: ({ id, data }: { id: string; data: TravelRuleFormValues }) =>
        travelRulesApi.update(id, data),
      onSuccess: ok('common.saveSuccess'),
      onError,
    }),
    remove: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        travelRulesApi.remove(id, version),
      onSuccess: ok('common.deleteSuccess'),
      onError,
    }),
  }
}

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
    pay: useMutation({
      mutationFn: (v: ExpensePayValues) => expensesApi.pay(v),
      onSuccess: ({ count }) => {
        toast.success(tr('expense.paidDone', { count }))
        return refresh()
      },
      onError,
    }),
    cancelPayment: useMutation({
      mutationFn: (e: Pick<Expense, 'id' | 'version'>) =>
        expensesApi.cancelPayment(e.id, e.version),
      onSuccess: () => {
        toast.success(tr('expense.paymentCanceled'))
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
