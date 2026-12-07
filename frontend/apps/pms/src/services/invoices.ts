import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, isOptimisticLockError, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type {
  Invoice,
  InvoiceCandidate,
  InvoiceFormValues,
  InvoiceQuery,
  OrderBilling,
} from '@/types/invoice'

export const invoicesApi = {
  list: (query: InvoiceQuery) => http.get<PageResult<Invoice>>('/invoices', query),
  /** 不存在（已删除、链接错误）时由画面显示提示，不弹出错误 */
  detail: (id: string) => http.get<Invoice>(`/invoices/${id}`, undefined, { showError: false }),
  create: (data: InvoiceFormValues) => http.post<Invoice>('/invoices', data),
  update: (id: string, data: InvoiceFormValues) => http.put<Invoice>(`/invoices/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/invoices/${id}`, { searchParams: { version } }),
  /** 確定（発行）：番号を採番 */
  issue: (id: string, version: number) => http.post<Invoice>(`/invoices/${id}/issue`, { version }),
  cancel: (id: string, version: number) =>
    http.post<Invoice>(`/invoices/${id}/cancel`, { version }),
  /** 受注から一括作成の候補（month は yyyy-MM） */
  candidates: (month: string) => http.get<InvoiceCandidate[]>('/invoices/candidates', { month }),
  generate: (month: string, orderIds: string[]) =>
    http.post<Invoice[]>('/invoices/generate', { month, orderIds }),
  orderBilling: (orderId: string) => http.get<OrderBilling>('/invoices/order-billing', { orderId }),
}

export const invoiceHooks = createCrudHooks('invoices', invoicesApi)

export const useInvoiceCandidates = (month: string) =>
  useQuery({
    queryKey: [...invoiceHooks.keys.all, 'candidates', month],
    queryFn: () => invoicesApi.candidates(month),
  })

export const useOrderBilling = (orderId: string) =>
  useQuery({
    queryKey: [...invoiceHooks.keys.all, 'order-billing', orderId],
    queryFn: () => invoicesApi.orderBilling(orderId),
  })

/** 確定・取消・一括作成。成功後は請求書の一覧・詳細・請求状況を読み直す */
export function useInvoiceActions() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: invoiceHooks.keys.all })
  const onError = (e: unknown) => {
    if (isOptimisticLockError(e)) return refresh()
  }
  return {
    issue: useMutation({
      mutationFn: (i: Invoice) => invoicesApi.issue(i.id, i.version),
      onSuccess: () => {
        toast.success(tr('invoice.issued'))
        return refresh()
      },
      onError,
    }),
    cancel: useMutation({
      mutationFn: (i: Invoice) => invoicesApi.cancel(i.id, i.version),
      onSuccess: () => {
        toast.success(tr('invoice.cancelledToast'))
        return refresh()
      },
      onError,
    }),
    generate: useMutation({
      mutationFn: ({ month, orderIds }: { month: string; orderIds: string[] }) =>
        invoicesApi.generate(month, orderIds),
      onSuccess: (created) => {
        toast.success(tr('invoice.generate.result', { count: created.length }))
        return refresh()
      },
    }),
  }
}
