import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { PriorPayment, PriorPaymentFormValues, PriorPaymentList } from '@/types/prior-payment'

const url = (employeeId: string) => `/employees/${employeeId}/prior-payments`

/** 導入前の給与支払実績（参照 payroll:view、編集 payroll:edit） */
export const priorPaymentsApi = {
  list: (employeeId: string, year: number) => http.get<PriorPaymentList>(url(employeeId), { year }),
  create: (employeeId: string, data: PriorPaymentFormValues) =>
    http.post<PriorPayment>(url(employeeId), data),
  update: (employeeId: string, id: string, data: PriorPaymentFormValues) =>
    http.put<PriorPayment>(`${url(employeeId)}/${id}`, data),
  remove: (employeeId: string, id: string, version: number) =>
    http.delete<void>(`${url(employeeId)}/${id}`, { searchParams: { version } }),
}

export const usePriorPayments = (employeeId: string, year: number) =>
  useQuery({
    queryKey: ['prior-payments', employeeId, year],
    queryFn: () => priorPaymentsApi.list(employeeId, year),
  })

type Message = 'common.createSuccess' | 'common.saveSuccess' | 'common.deleteSuccess'

/** 登録・変更・削除。年末調整の計算結果（再計算が必要か）も読み直す */
export function usePriorPaymentWrites(employeeId: string) {
  const queryClient = useQueryClient()
  const done = (message: Message) => () => {
    toast.success(tr(message))
    void queryClient.invalidateQueries({ queryKey: ['prior-payments', employeeId] })
    void queryClient.invalidateQueries({ queryKey: ['year-end'] })
  }
  return {
    create: useMutation({
      mutationFn: (data: PriorPaymentFormValues) => priorPaymentsApi.create(employeeId, data),
      onSuccess: done('common.createSuccess'),
    }),
    update: useMutation({
      mutationFn: ({ id, data }: { id: string; data: PriorPaymentFormValues }) =>
        priorPaymentsApi.update(employeeId, id, data),
      onSuccess: done('common.saveSuccess'),
    }),
    remove: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        priorPaymentsApi.remove(employeeId, id, version),
      onSuccess: done('common.deleteSuccess'),
    }),
  }
}
