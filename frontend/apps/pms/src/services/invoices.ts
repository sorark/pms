import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, isOptimisticLockError, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import { useInvalidateApprovals, type ApprovalRequest } from '@sorark/raku/system'
import type {
  Invoice,
  InvoiceCancelValues,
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
  /** 確定申請（経理の承認で確定。承認・差し戻し等は框架の /approvals） */
  requestIssue: (invoiceId: string, version: number) =>
    http.post<ApprovalRequest>('/invoices/issue-requests', { invoiceId, version }),
  /** 差し戻し後、修正した請求書で再申請（version は申請の版本号） */
  resubmitIssue: (approvalId: string, version: number) =>
    http.put<ApprovalRequest>(`/invoices/issue-requests/${approvalId}`, { version }),
  /** 確定した請求書の取消（理由は営業担当に通知） */
  cancel: (id: string, data: InvoiceCancelValues) =>
    http.post<Invoice>(`/invoices/${id}/cancel`, data),
  /** 受注から一括作成の候補（month は yyyy-MM） */
  candidates: (month: string) => http.get<InvoiceCandidate[]>('/invoices/candidates', { month }),
  generate: (month: string, orderIds: string[]) =>
    http.post<Invoice[]>('/invoices/generate', { month, orderIds }),
  orderBilling: (orderId: string) => http.get<OrderBilling>('/invoices/order-billing', { orderId }),
  /** 請求書 PDF（確定時に保存したもの。下書きは透かし入りのプレビュー） */
  pdf: (id: string) => http.blob(`/invoices/${id}/pdf`),
}

/**
 * PDF を新しいタブで開く。接口需要登录凭证，不能用普通链接：先同步打开空白页（避免被拦截），
 * 取得后再跳转到 blob URL；浏览器仍然拦截时改为下载。
 */
export async function openInvoicePdf(id: string, filename: string) {
  const tab = window.open('', '_blank')
  try {
    const url = URL.createObjectURL(await invoicesApi.pdf(id))
    if (tab) tab.location.href = url
    else {
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    tab?.close()
    throw e
  }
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

/** 確定申請・取消・一括作成。成功後は請求書の一覧・詳細・請求状況（と申請）を読み直す */
export function useInvoiceActions() {
  const qc = useQueryClient()
  const invalidateApprovals = useInvalidateApprovals()
  const refresh = () => qc.invalidateQueries({ queryKey: invoiceHooks.keys.all })
  const onError = (e: unknown) => {
    if (isOptimisticLockError(e)) return refresh()
  }
  return {
    requestIssue: useMutation({
      mutationFn: (i: Invoice) => invoicesApi.requestIssue(i.id, i.version),
      onSuccess: () => {
        toast.success(tr('invoice.requested'))
        return Promise.all([refresh(), invalidateApprovals()])
      },
      onError,
    }),
    resubmitIssue: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        invoicesApi.resubmitIssue(id, version),
      onSuccess: () => {
        toast.success(tr('approval.resubmitted'))
        return Promise.all([refresh(), invalidateApprovals()])
      },
    }),
    cancel: useMutation({
      mutationFn: (data: InvoiceCancelValues & { id: string }) => {
        const { id, ...body } = data
        return invoicesApi.cancel(id, body)
      },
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
