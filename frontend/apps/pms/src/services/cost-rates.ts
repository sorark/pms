import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { CostRate, CostRateFormValues } from '@/types/cost-rate'

const url = (employeeId: string) => `/employees/${employeeId}/cost-rates`

export const costRatesApi = {
  /** 単価の履歴（新しい適用開始月から）。参照・編集とも employee:cost */
  list: (employeeId: string) => http.get<CostRate[]>(url(employeeId)),
  create: (employeeId: string, data: CostRateFormValues) =>
    http.post<CostRate>(url(employeeId), data),
  update: (employeeId: string, id: string, data: CostRateFormValues) =>
    http.put<CostRate>(`${url(employeeId)}/${id}`, data),
  remove: (employeeId: string, id: string, version: number) =>
    http.delete<void>(`${url(employeeId)}/${id}`, { searchParams: { version } }),
}

export const useCostRates = (employeeId: string) =>
  useQuery({
    queryKey: ['cost-rates', employeeId],
    queryFn: () => costRatesApi.list(employeeId),
  })

/** 登録・変更・削除。単価が変わるとプロジェクトの労務費も変わる */
export function useCostRateWrites(employeeId: string) {
  const queryClient = useQueryClient()
  const done =
    (message: 'common.createSuccess' | 'common.saveSuccess' | 'common.deleteSuccess') => () => {
      toast.success(tr(message))
      void queryClient.invalidateQueries({ queryKey: ['cost-rates', employeeId] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    }
  return {
    create: useMutation({
      mutationFn: (data: CostRateFormValues) => costRatesApi.create(employeeId, data),
      onSuccess: done('common.createSuccess'),
    }),
    update: useMutation({
      mutationFn: ({ id, data }: { id: string; data: CostRateFormValues }) =>
        costRatesApi.update(employeeId, id, data),
      onSuccess: done('common.saveSuccess'),
    }),
    remove: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        costRatesApi.remove(employeeId, id, version),
      onSuccess: done('common.deleteSuccess'),
    }),
  }
}
