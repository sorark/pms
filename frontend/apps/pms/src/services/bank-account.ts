import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { BankAccount, BankAccountFormValues, PartnerBankAccount } from '@/types/bank-account'

/**
 * 振込口座の接口（社員 /employees/:id/bank-account・取引先 /partners/:id/bank-account）と Query hooks。
 * 未登録は null
 */
function bankAccountResource<T>(owner: 'employees' | 'partners') {
  const url = (id: string) => `/${owner}/${id}/bank-account`
  const key = (id: string) => [owner, id, 'bank-account'] as const
  const api = {
    get: async (id: string) => (await http.get<T | undefined>(url(id))) ?? null,
    save: (id: string, data: BankAccountFormValues) => http.put<T>(url(id), data),
    remove: (id: string, version: number) =>
      http.delete<void>(url(id), { searchParams: { version } }),
  }

  function useAccount(id: string, enabled = true) {
    return useQuery({ queryKey: key(id), queryFn: () => api.get(id), enabled })
  }

  function useSave(id: string) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (data: BankAccountFormValues) => api.save(id, data),
      onSuccess: (account) => {
        queryClient.setQueryData(key(id), account)
        toast.success(tr('common.saveSuccess'))
      },
      // 乐观锁冲突等：重新读取
      onError: () => queryClient.invalidateQueries({ queryKey: key(id) }),
    })
  }

  function useRemove(id: string) {
    const queryClient = useQueryClient()
    return useMutation({
      mutationFn: (version: number) => api.remove(id, version),
      onSuccess: () => {
        queryClient.setQueryData(key(id), null)
        toast.success(tr('common.deleteSuccess'))
      },
      onError: () => queryClient.invalidateQueries({ queryKey: key(id) }),
    })
  }

  return { api, useAccount, useSave, useRemove }
}

/** 社員の振込口座（権限 employee:bank） */
const employeeBankAccount = bankAccountResource<BankAccount>('employees')
export const bankAccountApi = employeeBankAccount.api
export const useBankAccount = employeeBankAccount.useAccount
export const useSaveBankAccount = employeeBankAccount.useSave
export const useRemoveBankAccount = employeeBankAccount.useRemove

/** 取引先の振込口座（支払先、権限 partner:bank。協力会社のみ） */
const partnerBankAccount = bankAccountResource<PartnerBankAccount>('partners')
export const partnerBankAccountApi = partnerBankAccount.api
export const usePartnerBankAccount = partnerBankAccount.useAccount
export const useSavePartnerBankAccount = partnerBankAccount.useSave
export const useRemovePartnerBankAccount = partnerBankAccount.useRemove
