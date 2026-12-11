import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import type { PayableSummary } from '@/types/payable'
import type {
  OpenBill,
  SupplierPayment,
  SupplierPaymentFormValues,
  SupplierPaymentQuery,
} from '@/types/supplier-payment'
import { supplierBillHooks } from './supplier-bills'

export const supplierPaymentsApi = {
  list: (query: SupplierPaymentQuery) =>
    http.get<PageResult<SupplierPayment>>('/supplier-payments', query),
  detail: (id: string) =>
    http.get<SupplierPayment>(`/supplier-payments/${id}`, undefined, { showError: false }),
  create: (data: SupplierPaymentFormValues) =>
    http.post<SupplierPayment>('/supplier-payments', data),
  update: (id: string, data: SupplierPaymentFormValues) =>
    http.put<SupplierPayment>(`/supplier-payments/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/supplier-payments/${id}`, { searchParams: { version } }),
  /** 一括支払登録：選んだ仕入の残高を仕入先ごとに一回の振込として登録 */
  batch: (paymentDate: string, billIds: string[]) =>
    http.post<SupplierPayment[]>('/supplier-payments/batch', { paymentDate, billIds }),
  /** 消込できる仕入（paymentId は編集中の支払：その消込を残高に戻す） */
  openBills: (partnerId: string, paymentId?: string) =>
    http.get<OpenBill[]>('/supplier-payments/open-bills', { partnerId, paymentId }),
  /** 全銀協フォーマットの総合振込データ（Shift_JIS） */
  zengin: (ids: string[]) =>
    http.blob('/supplier-payments/zengin', {
      searchParams: new URLSearchParams(ids.map((id) => ['ids', id])),
    }),
  /** 買掛金残高（仕入先別） */
  payables: () => http.get<PayableSummary>('/payables'),
}

export const supplierPaymentHooks = createCrudHooks('supplier-payments', supplierPaymentsApi)

/** 支払を変えると仕入の支払状況・買掛金も変わる：支払の保存・削除の後に仕入を読み直す */
export function useRefreshBills() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: supplierBillHooks.keys.all }),
      qc.invalidateQueries({ queryKey: supplierPaymentHooks.keys.all }),
    ])
}

/** 買掛金残高（支払の query key の下に置き、支払の登録で読み直す） */
export const usePayables = () =>
  useQuery({
    queryKey: [...supplierPaymentHooks.keys.all, 'payables'],
    queryFn: supplierPaymentsApi.payables,
  })

export const useOpenBills = (partnerId: string | undefined, paymentId?: string) =>
  useQuery({
    queryKey: [...supplierPaymentHooks.keys.all, 'open-bills', partnerId, paymentId],
    queryFn: () => supplierPaymentsApi.openBills(partnerId!, paymentId),
    enabled: !!partnerId,
  })

export function useBatchPayment() {
  const refresh = useRefreshBills()
  return useMutation({
    mutationFn: ({ paymentDate, billIds }: { paymentDate: string; billIds: string[] }) =>
      supplierPaymentsApi.batch(paymentDate, billIds),
    onSuccess: () => refresh(),
  })
}

/** 全銀データをダウンロードする（ファイル名は支払日） */
export async function downloadZengin(payments: Pick<SupplierPayment, 'id' | 'paymentDate'>[]) {
  const blob = await supplierPaymentsApi.zengin(payments.map((p) => p.id))
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `zengin-${payments[0].paymentDate.replaceAll('-', '')}.txt`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
