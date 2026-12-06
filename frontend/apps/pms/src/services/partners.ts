import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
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
  useQuery({ queryKey: contactsKey(partnerId), queryFn: () => contactsApi.list(partnerId) })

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
