import { useQuery } from '@tanstack/react-query'
import { http } from '@sorark/raku/core'
import type { Job } from '@sorark/raku/system'
import { invoiceHooks } from '@/services/invoices'
import type { ReceivableSummary } from '@/types/receivable'

export const receivablesApi = {
  /** 売掛金残高（取引先別・年齢別、基準日は今日） */
  summary: () => http.get<ReceivableSummary>('/receivables'),
  /** CSV 出力（後台任务） */
  export: () => http.post<Job>('/receivables/export'),
}

/** 請求書・入金が変わると残高も変わるので、請求書の query key の下に置く */
export const useReceivables = () =>
  useQuery({
    queryKey: [...invoiceHooks.keys.all, 'receivables'],
    queryFn: receivablesApi.summary,
  })
