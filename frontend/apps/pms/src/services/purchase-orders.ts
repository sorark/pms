import { useQuery } from '@tanstack/react-query'
import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import type { RemoteOptions } from '@sorark/raku/pro'
import type { Order } from '@/types/order'
import type { Margin, Purchase, PurchaseFormValues, PurchaseQuery } from '@/types/purchase'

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
}

export const purchaseHooks = createCrudHooks('purchase-orders', purchaseOrdersApi)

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
