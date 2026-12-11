import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, isOptimisticLockError, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type {
  SupplierBill,
  SupplierBillCandidate,
  SupplierBillFormValues,
  SupplierBillQuery,
  SupplierBillReopenValues,
} from '@/types/supplier-bill'

export const supplierBillsApi = {
  list: (query: SupplierBillQuery) => http.get<PageResult<SupplierBill>>('/supplier-bills', query),
  /** 不存在（已删除、链接错误）时由画面显示提示，不弹出错误 */
  detail: (id: string) =>
    http.get<SupplierBill>(`/supplier-bills/${id}`, undefined, { showError: false }),
  create: (data: SupplierBillFormValues) => http.post<SupplierBill>('/supplier-bills', data),
  update: (id: string, data: SupplierBillFormValues) =>
    http.put<SupplierBill>(`/supplier-bills/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/supplier-bills/${id}`, { searchParams: { version } }),
  /** 発注から作成（発注明細を引き継いだ下書き。month は yyyy-MM） */
  generate: (purchaseOrderId: string, month: string) =>
    http.post<SupplierBill>('/supplier-bills/generate', { purchaseOrderId, month }),
  /** 仕入登録の候補（その月の仕入がまだない発注済み・完了の発注） */
  candidates: (month: string) =>
    http.get<SupplierBillCandidate[]>('/supplier-bills/candidates', { month }),
  /** 確定（経理、買掛金に計上） */
  confirm: (id: string, version: number) =>
    http.post<SupplierBill>(`/supplier-bills/${id}/confirm`, { version }),
  /** 確定を取り消して下書きに戻す（理由は登録した人に通知） */
  reopen: (id: string, data: SupplierBillReopenValues) =>
    http.post<SupplierBill>(`/supplier-bills/${id}/reopen`, data),
}

export const supplierBillHooks = createCrudHooks('supplier-bills', supplierBillsApi)

export const useSupplierBillCandidates = (month: string) =>
  useQuery({
    queryKey: [...supplierBillHooks.keys.all, 'candidates', month],
    queryFn: () => supplierBillsApi.candidates(month),
  })

/** 発注から作成・確定・下書きに戻す。成功後は仕入の一覧・詳細を読み直す */
export function useSupplierBillActions() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: supplierBillHooks.keys.all })
  const onError = (e: unknown) => {
    if (isOptimisticLockError(e)) return refresh()
  }
  return {
    generate: useMutation({
      mutationFn: ({ purchaseOrderId, month }: { purchaseOrderId: string; month: string }) =>
        supplierBillsApi.generate(purchaseOrderId, month),
      onSuccess: () => refresh(),
    }),
    confirm: useMutation({
      mutationFn: (b: SupplierBill) => supplierBillsApi.confirm(b.id, b.version),
      onSuccess: () => {
        toast.success(tr('supplierBill.confirmed'))
        return refresh()
      },
      onError,
    }),
    reopen: useMutation({
      mutationFn: ({ id, ...body }: SupplierBillReopenValues & { id: string }) =>
        supplierBillsApi.reopen(id, body),
      onSuccess: () => {
        toast.success(tr('supplierBill.reopened'))
        return refresh()
      },
      onError,
    }),
  }
}
