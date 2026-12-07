import { http } from '@sorark/raku/core'
import type { PageResult } from '@sorark/raku/core'
import type { Job } from '@sorark/raku/system'
import type {
  Customer,
  CustomerFormValues,
  CustomerMailRequest,
  CustomerQuery,
} from '@/types/customer'
import { createCrudHooks } from '@sorark/raku/core'

export const customersApi = {
  list: (query: CustomerQuery) => http.get<PageResult<Customer>>('/customers', query),
  detail: (id: string) => http.get<Customer>(`/customers/${id}`),
  create: (data: CustomerFormValues) => http.post<Customer>('/customers', data),
  update: (id: string, data: CustomerFormValues) => http.put<Customer>(`/customers/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/customers/${id}`, { searchParams: { version } }),
  /** 导出 CSV（后台任务）：与列表相同的筛选条件 */
  export: (filters: Pick<CustomerQuery, 'keyword' | 'level' | 'status'>) =>
    http.post<Job>('/customers/export', filters),
  /** 导入 CSV（后台任务）：先上传文件，再提交文件 ID */
  import: (fileId: string) => http.post<Job>('/customers/import', { fileId }),
  /** 给客户发送邮件（后台任务） */
  sendMail: (id: string, data: CustomerMailRequest) =>
    http.post<Job>(`/customers/${id}/mail`, data),
  /** 分享给其他用户（系统内通知），返回实际通知的人数 */
  share: (id: string, data: { userIds: string[]; mail?: boolean }) =>
    http.post<{ notified: number }>(`/customers/${id}/share`, data),
}

export const customerHooks = createCrudHooks('customers', customersApi)
