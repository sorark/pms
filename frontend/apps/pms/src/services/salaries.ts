import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type {
  ResidentTax,
  ResidentTaxFormValues,
  Salary,
  SalaryFormValues,
  SalaryListQuery,
  SalaryListRow,
} from '@/types/salary'

const salaryUrl = (employeeId: string) => `/employees/${employeeId}/salaries`
const taxUrl = (employeeId: string) => `/employees/${employeeId}/resident-taxes`

/** 参照 payroll:view、編集 payroll:edit */
export const salariesApi = {
  /** 給与一覧：対象月に在籍している正社員・契約社員と、その月に適用される設定・住民税 */
  overview: (query: SalaryListQuery) => http.get<PageResult<SalaryListRow>>('/salaries', query),
  /** 給与設定の履歴（新しい適用開始月から） */
  list: (employeeId: string) => http.get<Salary[]>(salaryUrl(employeeId)),
  create: (employeeId: string, data: SalaryFormValues) =>
    http.post<Salary>(salaryUrl(employeeId), data),
  update: (employeeId: string, id: string, data: SalaryFormValues) =>
    http.put<Salary>(`${salaryUrl(employeeId)}/${id}`, data),
  remove: (employeeId: string, id: string, version: number) =>
    http.delete<void>(`${salaryUrl(employeeId)}/${id}`, { searchParams: { version } }),
}

export const residentTaxesApi = {
  list: (employeeId: string) => http.get<ResidentTax[]>(taxUrl(employeeId)),
  create: (employeeId: string, data: ResidentTaxFormValues) =>
    http.post<ResidentTax>(taxUrl(employeeId), data),
  update: (employeeId: string, id: string, data: ResidentTaxFormValues) =>
    http.put<ResidentTax>(`${taxUrl(employeeId)}/${id}`, data),
  remove: (employeeId: string, id: string, version: number) =>
    http.delete<void>(`${taxUrl(employeeId)}/${id}`, { searchParams: { version } }),
}

export const useSalaryOverview = (query: SalaryListQuery) =>
  useQuery({
    queryKey: ['salaries', 'overview', query],
    queryFn: () => salariesApi.overview(query),
    placeholderData: keepPreviousData,
  })

export const useSalaries = (employeeId: string) =>
  useQuery({ queryKey: ['salaries', employeeId], queryFn: () => salariesApi.list(employeeId) })

export const useResidentTaxes = (employeeId: string) =>
  useQuery({
    queryKey: ['resident-taxes', employeeId],
    queryFn: () => residentTaxesApi.list(employeeId),
  })

type Message = 'common.createSuccess' | 'common.saveSuccess' | 'common.deleteSuccess'

/** 登録・変更・削除の mutation（給与設定と住民税で共通） */
function useWrites<V>(
  api: {
    create: (employeeId: string, data: V) => Promise<unknown>
    update: (employeeId: string, id: string, data: V) => Promise<unknown>
    remove: (employeeId: string, id: string, version: number) => Promise<void>
  },
  employeeId: string,
  key: string,
) {
  const queryClient = useQueryClient()
  const done = (message: Message) => () => {
    toast.success(tr(message))
    void queryClient.invalidateQueries({ queryKey: [key, employeeId] })
    void queryClient.invalidateQueries({ queryKey: ['salaries', 'overview'] })
  }
  return {
    create: useMutation({
      mutationFn: (data: V) => api.create(employeeId, data),
      onSuccess: done('common.createSuccess'),
    }),
    update: useMutation({
      mutationFn: ({ id, data }: { id: string; data: V }) => api.update(employeeId, id, data),
      onSuccess: done('common.saveSuccess'),
    }),
    remove: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        api.remove(employeeId, id, version),
      onSuccess: done('common.deleteSuccess'),
    }),
  }
}

export const useSalaryWrites = (employeeId: string) =>
  useWrites<SalaryFormValues>(salariesApi, employeeId, 'salaries')

export const useResidentTaxWrites = (employeeId: string) =>
  useWrites<ResidentTaxFormValues>(residentTaxesApi, employeeId, 'resident-taxes')
