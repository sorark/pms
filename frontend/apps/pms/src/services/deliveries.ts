import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import { useSubmitJob, type Job } from '@sorark/raku/system'
import type {
  DeliveryRecordValues,
  InvoiceDelivery,
  InvoiceMailValues,
  MailDraft,
} from '@/types/invoice-delivery'

/** 送付できる帳票：請求書・注文書（発注）。接口は /{resource}/{id}/mail-draft・mail・deliveries で共通 */
export type DeliveryResource = 'invoices' | 'purchase-orders'

export const deliveriesApi = (resource: DeliveryResource) => ({
  /** メール送信画面の初期値（宛先は先方担当者、CC は本人、件名・本文はテンプレート） */
  mailDraft: (id: string) => http.get<MailDraft>(`/${resource}/${id}/mail-draft`),
  /** 確定（承認）時の PDF を添付して送る（後台任务） */
  sendMail: (id: string, data: InvoiceMailValues) =>
    http.post<Job>(`/${resource}/${id}/mail`, data),
  list: (id: string) => http.get<InvoiceDelivery[]>(`/${resource}/${id}/deliveries`),
  /** 郵送・手渡しの記録 */
  record: (id: string, data: DeliveryRecordValues) =>
    http.post<InvoiceDelivery>(`/${resource}/${id}/deliveries`, data),
})

export const invoiceDeliveriesApi = deliveriesApi('invoices')
export const purchaseDeliveriesApi = deliveriesApi('purchase-orders')

/** 送信待ち・送信中のメールがある間は数秒ごとに読み直す（送信結果を表示する） */
export const useDeliveries = (resource: DeliveryResource, id: string) =>
  useQuery({
    queryKey: [resource, 'deliveries', id],
    queryFn: () => deliveriesApi(resource).list(id),
    refetchInterval: (q) =>
      q.state.data?.some((d) => d.mailStatus === 'queued' || d.mailStatus === 'running')
        ? 3000
        : false,
  })

export const useMailDraft = (resource: DeliveryResource, id: string, enabled: boolean) =>
  useQuery({
    queryKey: [resource, 'mail-draft', id],
    queryFn: () => deliveriesApi(resource).mailDraft(id),
    enabled,
    // 開くたびに最新のテンプレート・担当者で作り直す
    gcTime: 0,
    staleTime: 0,
  })

/** 送信・記録の後は帳票（一覧の送付状況）と送付記録を読み直す */
export function useDeliveryActions(resource: DeliveryResource, id: string) {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: [resource] })
  const api = deliveriesApi(resource)
  return {
    sendMail: useSubmitJob((data: InvoiceMailValues) => api.sendMail(id, data), {
      onSuccess: () => refresh(),
    }),
    record: useMutation({
      mutationFn: (data: DeliveryRecordValues) => api.record(id, data),
      onSuccess: () => {
        toast.success(tr('invoice.delivery.recorded'))
        return refresh()
      },
    }),
  }
}
