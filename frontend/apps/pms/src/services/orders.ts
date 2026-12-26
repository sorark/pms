import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, isOptimisticLockError, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import { useInvalidateApprovals, type ApprovalRequest } from '@sorark/raku/system'
import type { Order, OrderFormValues, OrderQuery } from '@/types/order'

export const ordersApi = {
  list: (query: OrderQuery) => http.get<PageResult<Order>>('/orders', query),
  /** 不存在（已删除、链接错误）时由画面显示提示，不弹出错误 */
  detail: (id: string) => http.get<Order>(`/orders/${id}`, undefined, { showError: false }),
  create: (data: OrderFormValues) => http.post<Order>('/orders', data),
  update: (id: string, data: OrderFormValues) => http.put<Order>(`/orders/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/orders/${id}`, { searchParams: { version } }),
  /** 承認申請（order:approve を持つ人の承認で受注。承認・差し戻し等は框架の /approvals） */
  submit: (id: string, version: number) =>
    http.post<ApprovalRequest>(`/orders/${id}/approval`, { version }),
  /** 差し戻し後、修正した受注で再申請（version は申請の版本号） */
  resubmit: (approvalId: string, version: number) =>
    http.put<ApprovalRequest>(`/orders/approvals/${approvalId}`, { version }),
}

export const orderHooks = createCrudHooks('orders', ordersApi)

/** 承認申請・再申請。受注と承認一覧を読み直す */
export function useOrderActions() {
  const qc = useQueryClient()
  const invalidateApprovals = useInvalidateApprovals()
  const refresh = () => qc.invalidateQueries({ queryKey: orderHooks.keys.all })
  return {
    submit: useMutation({
      mutationFn: (o: Pick<Order, 'id' | 'version'>) => ordersApi.submit(o.id, o.version),
      onSuccess: () => {
        toast.success(tr('order.submitted'))
        return Promise.all([refresh(), invalidateApprovals()])
      },
      onError: (e: unknown) => {
        if (isOptimisticLockError(e)) return refresh()
      },
    }),
    resubmit: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        ordersApi.resubmit(id, version),
      onSuccess: () => {
        toast.success(tr('approval.resubmitted'))
        return Promise.all([refresh(), invalidateApprovals()])
      },
    }),
  }
}
