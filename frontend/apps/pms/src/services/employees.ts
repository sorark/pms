import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type {
  Employee,
  EmployeeAccountValues,
  EmployeeFormValues,
  EmployeeQuery,
} from '@/types/employee'

export const employeesApi = {
  list: (query: EmployeeQuery) => http.get<PageResult<Employee>>('/employees', query),
  /** 不存在（已删除、链接错误）时由画面显示提示，不弹出错误 */
  detail: (id: string) => http.get<Employee>(`/employees/${id}`, undefined, { showError: false }),
  create: (data: EmployeeFormValues) => http.post<Employee>('/employees', data),
  update: (id: string, data: EmployeeFormValues) => http.put<Employee>(`/employees/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/employees/${id}`, { searchParams: { version } }),
  /** 创建登录账号并关联（需要 employee:edit 和 system:user:edit） */
  createAccount: (id: string, data: EmployeeAccountValues) =>
    http.post<Employee>(`/employees/${id}/account`, data),
}

export const employeeHooks = createCrudHooks('employees', employeesApi)

export function useCreateAccount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: EmployeeAccountValues }) =>
      employeesApi.createAccount(id, data),
    onSuccess: () => {
      toast.success(tr('employee.account.created'))
      // 社員一览的账号列、用户管理都会变化
      return queryClient.invalidateQueries()
    },
  })
}
