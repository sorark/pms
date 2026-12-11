import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, isOptimisticLockError, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import { useInvalidateApprovals, type ApprovalRequest } from '@sorark/raku/system'
import type { RemoteOptions } from '@sorark/raku/pro'
import type { Order } from '@/types/order'
import type { Margin, Purchase, PurchaseFormValues, PurchaseQuery } from '@/types/purchase'
import { openPdf } from './pdf'

export const purchaseOrdersApi = {
  list: (query: PurchaseQuery) => http.get<PageResult<Purchase>>('/purchase-orders', query),
  /** 不存在（已删除、链接错误）时由画面显示提示，不弹出错误 */
  detail: (id: string) =>
    http.get<Purchase>(`/purchase-orders/${id}`, undefined, { showError: false }),
  create: (data: PurchaseFormValues) => http.post<Purchase>('/purchase-orders', data),
  update: (id: string, data: PurchaseFormValues) =>
    http.put<Purchase>(`/purchase-orders/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/purchase-orders/${id}`, { searchParams: { version } }),
  /** 受注の粗利（受注金額 − 取消以外の発注金額） */
  margin: (salesOrderId: string) => http.get<Margin>('/purchase-orders/margin', { salesOrderId }),
  /** 承認申請（purchase:approve を持つ人の承認で発注済み。承認・差し戻し等は框架の /approvals） */
  submit: (id: string, version: number) =>
    http.post<ApprovalRequest>(`/purchase-orders/${id}/approval`, { version }),
  /** 差し戻し後、修正した発注で再申請（version は申請の版本号） */
  resubmit: (approvalId: string, version: number) =>
    http.put<ApprovalRequest>(`/purchase-orders/approvals/${approvalId}`, { version }),
  /** 注文書 PDF（承認時に保存したもの。下書きは透かし入りのプレビュー） */
  pdf: (id: string) => http.blob(`/purchase-orders/${id}/pdf`),
}

export const purchaseHooks = createCrudHooks('purchase-orders', purchaseOrdersApi)

/** 注文書 PDF を新しいタブで開く */
export const openPurchasePdf = (id: string, filename: string) =>
  openPdf(() => purchaseOrdersApi.pdf(id), filename)

/** 承認申請・再申請。発注と承認一覧を読み直す */
export function usePurchaseActions() {
  const qc = useQueryClient()
  const invalidateApprovals = useInvalidateApprovals()
  const refresh = () => qc.invalidateQueries({ queryKey: purchaseHooks.keys.all })
  return {
    submit: useMutation({
      mutationFn: (p: Pick<Purchase, 'id' | 'version'>) =>
        purchaseOrdersApi.submit(p.id, p.version),
      onSuccess: () => {
        toast.success(tr('purchase.submitted'))
        return Promise.all([refresh(), invalidateApprovals()])
      },
      onError: (e: unknown) => {
        if (isOptimisticLockError(e)) return refresh()
      },
    }),
    resubmit: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        purchaseOrdersApi.resubmit(id, version),
      onSuccess: () => {
        toast.success(tr('approval.resubmitted'))
        return Promise.all([refresh(), invalidateApprovals()])
      },
    }),
  }
}

/** 受注の粗利。発注を保存・削除すると 'purchase-orders' の下のキャッシュと一緒に読み直す */
export const useMargin = (salesOrderId: string, enabled = true) =>
  useQuery({
    queryKey: ['purchase-orders', 'margin', salesOrderId],
    queryFn: () => purchaseOrdersApi.margin(salesOrderId),
    enabled,
  })

/** 選択する受注（受注番号 + 件名）の可搜索下拉框 */
export const salesOrderRemoteOptions: RemoteOptions = {
  queryKey: ['orders', 'options'],
  search: (keyword, signal) =>
    http
      .get<PageResult<Order>>(
        '/orders',
        { keyword: keyword || undefined, pageSize: 20 },
        { signal, showError: false },
      )
      .then((page) => page.list.map((o) => ({ value: o.id, code: o.number, label: o.title }))),
  resolve: (id, signal) =>
    http
      .get<Order>(`/orders/${id}`, undefined, { signal, showError: false })
      .then((o) => ({ value: o.id, code: o.number, label: o.title })),
}
