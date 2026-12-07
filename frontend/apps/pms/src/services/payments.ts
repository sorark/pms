import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import type { OpenInvoice, Payment, PaymentFormValues, PaymentQuery } from '@/types/payment'
import { invoiceHooks } from './invoices'

export const paymentsApi = {
  list: (query: PaymentQuery) => http.get<PageResult<Payment>>('/payments', query),
  detail: (id: string) => http.get<Payment>(`/payments/${id}`, undefined, { showError: false }),
  create: (data: PaymentFormValues) => http.post<Payment>('/payments', data),
  update: (id: string, data: PaymentFormValues) => http.put<Payment>(`/payments/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/payments/${id}`, { searchParams: { version } }),
  /** 消込できる請求書（paymentId は編集中の入金：その消込を残高に戻す） */
  openInvoices: (partnerId: string, paymentId?: string) =>
    http.get<OpenInvoice[]>('/payments/open-invoices', { partnerId, paymentId }),
}

export const paymentHooks = createCrudHooks('payments', paymentsApi)

/** 入金を変えると請求書の入金状況も変わる：入金の保存・削除の後に請求書の一覧・詳細を読み直す */
export function useRefreshInvoices() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: invoiceHooks.keys.all })
}

export const useOpenInvoices = (partnerId: string | undefined, paymentId?: string) =>
  useQuery({
    queryKey: [...paymentHooks.keys.all, 'open-invoices', partnerId, paymentId],
    queryFn: () => paymentsApi.openInvoices(partnerId!, paymentId),
    enabled: !!partnerId,
  })
