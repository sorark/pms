import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http, isOptimisticLockError } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { Company, CompanyFormValues } from '@/types/company'

export const companyApi = {
  get: () => http.get<Company>('/company'),
  save: (data: CompanyFormValues) => http.put<Company>('/company', data),
}

const key = ['company'] as const

export const useCompany = () => useQuery({ queryKey: key, queryFn: companyApi.get })

export function useSaveCompany() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: companyApi.save,
    onSuccess: (data) => {
      toast.success(tr('common.saveSuccess'))
      qc.setQueryData(key, data)
    },
    onError: (e) => {
      if (isOptimisticLockError(e)) return qc.invalidateQueries({ queryKey: key })
    },
  })
}
