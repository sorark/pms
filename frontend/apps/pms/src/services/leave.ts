import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { LeaveDetail, LeaveGrantValues, LeaveQuery, LeaveRow } from '@/types/leave'

export const leaveApi = {
  /** 年休一覧（leave:view、在籍している正社員・契約社員） */
  list: (query: LeaveQuery) => http.get<PageResult<LeaveRow>>('/leaves', query),
  /** 社員の年休（本人または leave:view） */
  detail: (employeeId: string) => http.get<LeaveDetail>(`/leaves/${employeeId}`),
  addGrant: (employeeId: string, data: LeaveGrantValues) =>
    http.post<LeaveDetail>(`/leaves/${employeeId}/grants`, data),
  updateGrant: (id: string, data: LeaveGrantValues) =>
    http.put<LeaveDetail>(`/leaves/grants/${id}`, data),
  deleteGrant: (id: string, version: number) =>
    http.delete<LeaveDetail>(`/leaves/grants/${id}`, { searchParams: { version } }),
}

const KEY = ['leaves'] as const

export const useLeaveList = (query: LeaveQuery) =>
  useQuery({
    queryKey: [...KEY, 'list', query],
    queryFn: () => leaveApi.list(query),
    placeholderData: keepPreviousData,
  })

export const useLeave = (employeeId: string) =>
  useQuery({ queryKey: [...KEY, employeeId], queryFn: () => leaveApi.detail(employeeId) })

/** 付与の追加・調整・削除（leave:edit） */
export function useLeaveGrantWrites(employeeId: string) {
  const queryClient = useQueryClient()
  const done =
    (message: 'common.createSuccess' | 'common.saveSuccess' | 'common.deleteSuccess') => () => {
      toast.success(tr(message))
      void queryClient.invalidateQueries({ queryKey: KEY })
      void queryClient.invalidateQueries({ queryKey: ['work-months'] })
    }
  return {
    add: useMutation({
      mutationFn: (data: LeaveGrantValues) => leaveApi.addGrant(employeeId, data),
      onSuccess: done('common.createSuccess'),
    }),
    update: useMutation({
      mutationFn: ({ id, data }: { id: string; data: LeaveGrantValues }) =>
        leaveApi.updateGrant(id, data),
      onSuccess: done('common.saveSuccess'),
    }),
    remove: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        leaveApi.deleteGrant(id, version),
      onSuccess: done('common.deleteSuccess'),
    }),
  }
}
