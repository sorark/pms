import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { Option, RemoteOptions } from '@sorark/raku/pro'
import type { Schemas } from '@/api'
import type {
  ContactFormValues,
  Partner,
  PartnerContact,
  PartnerFormValues,
  PartnerQuery,
} from '@/types/partner'

export const partnersApi = {
  list: (query: PartnerQuery) => http.get<PageResult<Partner>>('/partners', query),
  /** 不存在（已删除、链接错误）时由画面显示提示，不弹出错误 */
  detail: (id: string) => http.get<Partner>(`/partners/${id}`, undefined, { showError: false }),
  create: (data: PartnerFormValues) => http.post<Partner>('/partners', data),
  update: (id: string, data: PartnerFormValues) => http.put<Partner>(`/partners/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/partners/${id}`, { searchParams: { version } }),
}

export const partnerHooks = createCrudHooks('partners', partnersApi)

/** 先方担当者（主担当が先頭） */
export const contactsApi = {
  list: (partnerId: string) => http.get<PartnerContact[]>(`/partners/${partnerId}/contacts`),
  create: (partnerId: string, data: ContactFormValues) =>
    http.post<PartnerContact>(`/partners/${partnerId}/contacts`, data),
  update: (partnerId: string, id: string, data: ContactFormValues) =>
    http.put<PartnerContact>(`/partners/${partnerId}/contacts/${id}`, data),
  remove: (partnerId: string, id: string, version: number) =>
    http.delete<void>(`/partners/${partnerId}/contacts/${id}`, { searchParams: { version } }),
}

const contactsKey = (partnerId: string) => ['partners', partnerId, 'contacts'] as const

export const useContacts = (partnerId: string) =>
  useQuery({
    queryKey: contactsKey(partnerId),
    queryFn: () => contactsApi.list(partnerId),
    enabled: !!partnerId,
  })

/** 担当者の追加・変更・削除。主担当が変わると他の担当者も変わるので一覧を読み直す */
export function useContactWrites(partnerId: string) {
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: contactsKey(partnerId) })
  const done = (message: string) => () => {
    toast.success(message)
    return refresh()
  }
  return {
    save: useMutation({
      mutationFn: ({ id, data }: { id?: string; data: ContactFormValues }) =>
        id ? contactsApi.update(partnerId, id, data) : contactsApi.create(partnerId, data),
      onSuccess: done(tr('common.saveSuccess')),
      onError: refresh,
    }),
    remove: useMutation({
      mutationFn: (c: PartnerContact) => contactsApi.remove(partnerId, c.id, c.version),
      onSuccess: done(tr('common.deleteSuccess')),
      onError: refresh,
    }),
  }
}

/** 选择取引先的下拉框选项（コード・名称，登录即可） */
export type PartnerOption = Schemas['PartnerOption']

const partnerOption = (p: PartnerOption): Option => ({ value: p.id, code: p.code, label: p.name })

/**
 * 选择協力会社的可搜索下拉框（远程搜索取引中的協力会社），值为取引先 ID，显示为「コード + 名称」：
 * { name: 'partnerId', type: 'combobox', remote: supplierRemoteOptions }
 */
export const supplierRemoteOptions: RemoteOptions = {
  queryKey: ['partners', 'options', 'supplier'],
  search: (keyword, signal) =>
    http
      .get<PartnerOption[]>(
        '/partners/options',
        { keyword, type: 'supplier' },
        { signal, showError: false },
      )
      .then((list) => list.map(partnerOption)),
  // 取引停止になった取引先も ID で取れる
  resolve: (id, signal) =>
    http
      .get<PartnerOption[]>('/partners/options', { ids: [id] }, { signal, showError: false })
      .then((list) => list.map(partnerOption)[0]),
}

/**
 * 选择顧客的可搜索下拉框（远程搜索取引中の顧客），值为取引先 ID，显示为「コード + 名称」：
 * { name: 'partnerId', type: 'combobox', remote: customerRemoteOptions }
 */
export const customerRemoteOptions: RemoteOptions = {
  queryKey: ['partners', 'options', 'customer'],
  search: (keyword, signal) =>
    http
      .get<PartnerOption[]>(
        '/partners/options',
        { keyword, type: 'customer' },
        { signal, showError: false },
      )
      .then((list) => list.map(partnerOption)),
  resolve: supplierRemoteOptions.resolve,
}

/**
 * 協力会社の ID → 名称（修改历史中显示所属会社名）。取引中の協力会社と、指定した ID（現在の所属会社）を取得する。
 * 見つからない ID は undefined（履歴では ID のまま表示）
 */
export function usePartnerNames(currentId?: string | null) {
  const { data } = useQuery({
    queryKey: ['partners', 'options', 'names', currentId ?? null],
    queryFn: async () => {
      const [suppliers, current] = await Promise.all([
        http.get<PartnerOption[]>('/partners/options', { type: 'supplier' }, { showError: false }),
        currentId
          ? http.get<PartnerOption[]>(
              '/partners/options',
              { ids: [currentId] },
              { showError: false },
            )
          : Promise.resolve([]),
      ])
      return new Map([...suppliers, ...current].map((p) => [p.id, p.name]))
    },
  })
  return data ?? new Map<string, string>()
}
