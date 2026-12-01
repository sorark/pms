import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import type { Employee, EmployeeFormValues, EmployeeQuery } from '@/types/employee'

export const employeesApi = {
  list: (query: EmployeeQuery) => http.get<PageResult<Employee>>('/employees', query),
  detail: (id: string) => http.get<Employee>(`/employees/${id}`),
  create: (data: EmployeeFormValues) => http.post<Employee>('/employees', data),
  update: (id: string, data: EmployeeFormValues) => http.put<Employee>(`/employees/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/employees/${id}`, { searchParams: { version } }),
}

export const employeeHooks = createCrudHooks('employees', employeesApi)
