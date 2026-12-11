import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { http } from '@sorark/raku/core'
import type { Job } from '@sorark/raku/system'
import type { ProfitQuery, ProfitSummary } from '@/types/profit'

export const profitsApi = {
  /** 月度粗利（推移・部署別 / 受注別・合計） */
  summary: (query: ProfitQuery) => http.get<ProfitSummary>('/profits', { ...query }),
  /** CSV 出力（後台任务、条件は画面と同じ） */
  export: (query: ProfitQuery) =>
    http.post<Job>('/profits/export', undefined, {
      searchParams: Object.fromEntries(
        Object.entries(query).filter((e): e is [string, string] => !!e[1]),
      ),
    }),
}

export const useProfits = (query: ProfitQuery) =>
  useQuery({
    queryKey: ['profits', query],
    queryFn: () => profitsApi.summary(query),
    placeholderData: keepPreviousData,
  })
