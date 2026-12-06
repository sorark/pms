import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { Option, RemoteOptions } from '@sorark/raku/pro'
import type { Schemas } from '@/api'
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

/** 选择社員的下拉框选项（社員コード・氏名，登录即可） */
export type EmployeeOption = Schemas['EmployeeOption']

const employeeOption = (e: EmployeeOption): Option => ({ value: e.id, code: e.code, label: e.name })

/**
 * 选择社員的可搜索下拉框（远程搜索在籍社員），值为社員 ID，显示为「社員コード + 氏名」：
 * { name: 'ownerId', type: 'combobox', remote: employeeRemoteOptions }
 */
export const employeeRemoteOptions: RemoteOptions = {
  queryKey: ['employees', 'options'],
  search: (keyword, signal) =>
    http
      .get<EmployeeOption[]>('/employees/options', { keyword }, { signal, showError: false })
      .then((list) => list.map(employeeOption)),
  // 退職者など検索に出ない社員も ID で取れる
  resolve: (id, signal) =>
    http
      .get<EmployeeOption[]>('/employees/options', { ids: [id] }, { signal, showError: false })
      .then((list) => list.map(employeeOption)[0]),
}
