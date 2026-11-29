import { http } from '@sorark/raku/core'
import type { PageResult } from '@sorark/raku/core'
import type { Customer, CustomerFormValues, CustomerQuery } from '@/types/customer'
import { createCrudHooks } from '@sorark/raku/core'

export const customersApi = {
  list: (query: CustomerQuery) => http.get<PageResult<Customer>>('/customers', query),
  detail: (id: string) => http.get<Customer>(`/customers/${id}`),
  create: (data: CustomerFormValues) => http.post<Customer>('/customers', data),
  update: (id: string, data: CustomerFormValues) => http.put<Customer>(`/customers/${id}`, data),
  remove: (id: string) => http.delete<void>(`/customers/${id}`),
}

export const customerHooks = createCrudHooks('customers', customersApi)
