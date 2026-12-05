import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { BankAccount, BankAccountFormValues } from '@/types/bank-account'

/** 社員の振込口座（権限 employee:bank）。未登録は null */
export const bankAccountApi = {
  get: async (employeeId: string) =>
    (await http.get<BankAccount | undefined>(`/employees/${employeeId}/bank-account`)) ?? null,
  save: (employeeId: string, data: BankAccountFormValues) =>
    http.put<BankAccount>(`/employees/${employeeId}/bank-account`, data),
  remove: (employeeId: string, version: number) =>
    http.delete<void>(`/employees/${employeeId}/bank-account`, { searchParams: { version } }),
}

const key = (employeeId: string) => ['employees', employeeId, 'bank-account'] as const

export function useBankAccount(employeeId: string, enabled = true) {
  return useQuery({
    queryKey: key(employeeId),
    queryFn: () => bankAccountApi.get(employeeId),
    enabled,
  })
}

export function useSaveBankAccount(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: BankAccountFormValues) => bankAccountApi.save(employeeId, data),
    onSuccess: (account) => {
      queryClient.setQueryData(key(employeeId), account)
      toast.success(tr('common.saveSuccess'))
    },
    // 乐观锁冲突等：重新读取
    onError: () => queryClient.invalidateQueries({ queryKey: key(employeeId) }),
  })
}

export function useRemoveBankAccount(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (version: number) => bankAccountApi.remove(employeeId, version),
    onSuccess: () => {
      queryClient.setQueryData(key(employeeId), null)
      toast.success(tr('common.deleteSuccess'))
    },
    onError: () => queryClient.invalidateQueries({ queryKey: key(employeeId) }),
  })
}
