import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { tr } from '../i18n/translate'
import { isOptimisticLockError } from './request'
import type { PageResult } from './types/api'

export interface CrudApi<T, Q, F> {
  list: (query: Q) => Promise<PageResult<T>>
  detail?: (id: string) => Promise<T>
  create?: (data: F) => Promise<T>
  update?: (id: string, data: F) => Promise<T>
  /** 删除时带上读取时的 version，已被他人修改则返回 409 */
  remove?: (id: string, version: number) => Promise<void>
}

/**
 * 根据一组 CRUD 接口生成 TanStack Query hooks，
 * 统一 queryKey、成功提示、写操作后列表失效。
 */
export function createCrudHooks<T, Q, F>(resource: string, api: CrudApi<T, Q, F>) {
  const keys = {
    all: [resource] as const,
    list: (q: Q) => [resource, 'list', q] as const,
    detail: (id: string) => [resource, 'detail', id] as const,
  }

  function need<K extends keyof CrudApi<T, Q, F>>(name: K) {
    const fn = api[name]
    if (!fn) throw new Error(`[${resource}] api.${String(name)} is not implemented`)
    return fn as NonNullable<CrudApi<T, Q, F>[K]>
  }

  return {
    keys,
    useList: (query: Q) =>
      useQuery({
        queryKey: keys.list(query),
        queryFn: () => api.list(query),
        placeholderData: keepPreviousData,
      }),
    useDetail: (id?: string) =>
      useQuery({
        queryKey: keys.detail(id ?? ''),
        queryFn: () => need('detail')(id!),
        enabled: !!id,
      }),
    useCreate: () => {
      const qc = useQueryClient()
      return useMutation({
        mutationFn: (data: F) => need('create')(data),
        onSuccess: () => {
          toast.success(tr('common.createSuccess'))
          return qc.invalidateQueries({ queryKey: keys.all })
        },
      })
    },
    useUpdate: () => {
      const qc = useQueryClient()
      return useMutation({
        mutationFn: ({ id, data }: { id: string; data: F }) => need('update')(id, data),
        onSuccess: () => {
          toast.success(tr('common.saveSuccess'))
          return qc.invalidateQueries({ queryKey: keys.all })
        },
        // 已被他人修改：刷新列表，让用户重新打开时拿到最新数据和版本
        onError: (e) => {
          if (isOptimisticLockError(e)) return qc.invalidateQueries({ queryKey: keys.all })
        },
      })
    },
    useRemove: () => {
      const qc = useQueryClient()
      return useMutation({
        /** 传入列表行即可（需要 id、version） */
        mutationFn: ({ id, version }: { id: string; version: number }) =>
          need('remove')(id, version),
        onSuccess: () => {
          toast.success(tr('common.deleteSuccess'))
          return qc.invalidateQueries({ queryKey: keys.all })
        },
        onError: (e) => {
          if (isOptimisticLockError(e)) return qc.invalidateQueries({ queryKey: keys.all })
        },
      })
    },
  }
}
