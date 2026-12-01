import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { Dept, DeptFormValues } from '@/types/dept'
import type { Position, PositionFormValues } from '@/types/position'

/** 部署、役職：数量少，一次取全部（社員画面的选项也使用，登录即可查看） */
export const deptsApi = {
  list: () => http.get<Dept[]>('/depts'),
  create: (data: DeptFormValues) => http.post<Dept>('/depts', data),
  update: (id: string, data: DeptFormValues) => http.put<Dept>(`/depts/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/depts/${id}`, { searchParams: { version } }),
}

export const positionsApi = {
  list: () => http.get<Position[]>('/positions'),
  create: (data: PositionFormValues) => http.post<Position>('/positions', data),
  update: (id: string, data: PositionFormValues) => http.put<Position>(`/positions/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/positions/${id}`, { searchParams: { version } }),
}

export const DEPT_KEY = ['depts'] as const
export const POSITION_KEY = ['positions'] as const

export const useDepts = () => useQuery({ queryKey: DEPT_KEY, queryFn: deptsApi.list })
export const usePositions = () => useQuery({ queryKey: POSITION_KEY, queryFn: positionsApi.list })

type Api<V> = {
  create: (data: V) => Promise<unknown>
  update: (id: string, data: V) => Promise<unknown>
  remove: (id: string, version: number) => Promise<void>
}

/** 新建 / 更新 / 删除，成功后提示并刷新一览（社員一览也引用名称，一并刷新） */
function useWrites<V>(key: readonly string[], api: Api<V>) {
  const queryClient = useQueryClient()
  const done =
    (message: 'common.createSuccess' | 'common.saveSuccess' | 'common.deleteSuccess') => () => {
      toast.success(tr(message))
      void queryClient.invalidateQueries({ queryKey: key })
      void queryClient.invalidateQueries({ queryKey: ['employees'] })
    }
  return {
    create: useMutation({ mutationFn: api.create, onSuccess: done('common.createSuccess') }),
    update: useMutation({
      mutationFn: ({ id, data }: { id: string; data: V }) => api.update(id, data),
      onSuccess: done('common.saveSuccess'),
    }),
    remove: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) => api.remove(id, version),
      onSuccess: done('common.deleteSuccess'),
    }),
  }
}

export const useDeptWrites = () => useWrites(DEPT_KEY, deptsApi)
export const usePositionWrites = () => useWrites(POSITION_KEY, positionsApi)
