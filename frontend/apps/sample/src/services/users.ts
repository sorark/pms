import { http } from '@raku/framework/core'
import type { PageResult } from '@raku/framework/core'
import type { User, UserFormValues, UserQuery } from '@/types/user'
import { createCrudHooks } from '@raku/framework/core'

export const usersApi = {
  list: (query: UserQuery) => http.get<PageResult<User>>('/users', query),
  detail: (id: string) => http.get<User>(`/users/${id}`),
  create: (data: UserFormValues) => http.post<User>('/users', data),
  update: (id: string, data: UserFormValues) => http.put<User>(`/users/${id}`, data),
  remove: (id: string) => http.delete<void>(`/users/${id}`),
}

export const userHooks = createCrudHooks('users', usersApi)
