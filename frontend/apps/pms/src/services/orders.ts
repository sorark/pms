import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import type { Order, OrderFormValues, OrderQuery } from '@/types/order'

export const ordersApi = {
  list: (query: OrderQuery) => http.get<PageResult<Order>>('/orders', query),
  /** 不存在（已删除、链接错误）时由画面显示提示，不弹出错误 */
  detail: (id: string) => http.get<Order>(`/orders/${id}`, undefined, { showError: false }),
  create: (data: OrderFormValues) => http.post<Order>('/orders', data),
  update: (id: string, data: OrderFormValues) => http.put<Order>(`/orders/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/orders/${id}`, { searchParams: { version } }),
}

export const orderHooks = createCrudHooks('orders', ordersApi)
