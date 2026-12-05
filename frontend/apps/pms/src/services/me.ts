import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { BankAccount } from '@/types/bank-account'
import type { MyContactValues, MyEmployee } from '@/types/employee'

/** マイページ：登录用户本人的社員信息（登录即可，不需要社員权限） */
export const meApi = {
  // 没有关联社員时为 404：由画面显示提示，不弹出错误
  employee: () => http.get<MyEmployee>('/me/employee', undefined, { showError: false }),
  updateContact: (data: MyContactValues) => http.put<MyEmployee>('/me/employee/contact', data),
  /** 未登记为 null */
  bankAccount: async () => (await http.get<BankAccount | undefined>('/me/bank-account')) ?? null,
}

export const ME_KEYS = {
  employee: ['me', 'employee'] as const,
  bankAccount: ['me', 'bank-account'] as const,
}

export function useMyEmployee() {
  // 404（没有关联社員）不重试
  return useQuery({ queryKey: ME_KEYS.employee, queryFn: meApi.employee, retry: false })
}

export function useMyBankAccount(enabled = true) {
  return useQuery({ queryKey: ME_KEYS.bankAccount, queryFn: meApi.bankAccount, enabled })
}

export function useUpdateMyContact() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: meApi.updateContact,
    onSuccess: (me) => {
      queryClient.setQueryData(ME_KEYS.employee, me)
      toast.success(tr('common.saveSuccess'))
    },
    // 乐观锁冲突（他人刚修改过）：重新读取
    onError: () => queryClient.invalidateQueries({ queryKey: ME_KEYS.employee }),
  })
}
