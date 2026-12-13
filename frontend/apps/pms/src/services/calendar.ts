import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { Holiday, HolidayFormValues } from '@/types/calendar'

export const calendarApi = {
  /** その年の会社の休日（登录即可） */
  list: (year: number) => http.get<Holiday[]>('/holidays', { year }),
  create: (data: HolidayFormValues) => http.post<Holiday>('/holidays', data),
  update: (id: string, data: HolidayFormValues) => http.put<Holiday>(`/holidays/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/holidays/${id}`, { searchParams: { version } }),
}

const KEY = ['holidays'] as const

export const useHolidays = (year: number) =>
  useQuery({ queryKey: [...KEY, year], queryFn: () => calendarApi.list(year) })

/** 休日の登録・変更・削除（calendar:edit）。作業表の休日も変わるので作業時間も読み直す */
export function useHolidayWrites() {
  const queryClient = useQueryClient()
  const done =
    (message: 'common.createSuccess' | 'common.saveSuccess' | 'common.deleteSuccess') => () => {
      toast.success(tr(message))
      void queryClient.invalidateQueries({ queryKey: KEY })
      void queryClient.invalidateQueries({ queryKey: ['work-months'] })
    }
  return {
    create: useMutation({
      mutationFn: calendarApi.create,
      onSuccess: done('common.createSuccess'),
    }),
    update: useMutation({
      mutationFn: ({ id, data }: { id: string; data: HolidayFormValues }) =>
        calendarApi.update(id, data),
      onSuccess: done('common.saveSuccess'),
    }),
    remove: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        calendarApi.remove(id, version),
      onSuccess: done('common.deleteSuccess'),
    }),
  }
}
