import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import { useSubmitJob, type Job } from '@sorark/raku/system'
import { invoiceHooks } from '@/services/invoices'
import type {
  DeliveryRecordValues,
  InvoiceDelivery,
  InvoiceMailValues,
  MailDraft,
} from '@/types/invoice-delivery'

export const invoiceDeliveriesApi = {
  /** メール送信画面の初期値（宛先は先方担当者、CC は本人、件名・本文は自社情報のテンプレート） */
  mailDraft: (invoiceId: string) => http.get<MailDraft>(`/invoices/${invoiceId}/mail-draft`),
  /** 確定時の PDF を添付して送る（後台任务） */
  sendMail: (invoiceId: string, data: InvoiceMailValues) =>
    http.post<Job>(`/invoices/${invoiceId}/mail`, data),
  list: (invoiceId: string) => http.get<InvoiceDelivery[]>(`/invoices/${invoiceId}/deliveries`),
  /** 郵送・手渡しの記録 */
  record: (invoiceId: string, data: DeliveryRecordValues) =>
    http.post<InvoiceDelivery>(`/invoices/${invoiceId}/deliveries`, data),
}

const deliveryKey = (invoiceId: string) => [...invoiceHooks.keys.all, 'deliveries', invoiceId]

/** 送信待ち・送信中のメールがある間は数秒ごとに読み直す（送信結果を表示する） */
export const useInvoiceDeliveries = (invoiceId: string) =>
  useQuery({
    queryKey: deliveryKey(invoiceId),
    queryFn: () => invoiceDeliveriesApi.list(invoiceId),
    refetchInterval: (q) =>
      q.state.data?.some((d) => d.mailStatus === 'queued' || d.mailStatus === 'running')
        ? 3000
        : false,
  })

export const useMailDraft = (invoiceId: string, enabled: boolean) =>
  useQuery({
    queryKey: [...invoiceHooks.keys.all, 'mail-draft', invoiceId],
    queryFn: () => invoiceDeliveriesApi.mailDraft(invoiceId),
    enabled,
    // 開くたびに最新のテンプレート・担当者で作り直す
    gcTime: 0,
    staleTime: 0,
  })

/** 送信・記録の後は請求書（一覧の送付状況）と送付記録を読み直す */
export function useDeliveryActions(invoiceId: string) {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: invoiceHooks.keys.all })
  return {
    sendMail: useSubmitJob(
      (data: InvoiceMailValues) => invoiceDeliveriesApi.sendMail(invoiceId, data),
      {
        onSuccess: () => refresh(),
      },
    ),
    record: useMutation({
      mutationFn: (data: DeliveryRecordValues) => invoiceDeliveriesApi.record(invoiceId, data),
      onSuccess: () => {
        toast.success(tr('invoice.delivery.recorded'))
        return refresh()
      },
    }),
  }
}
