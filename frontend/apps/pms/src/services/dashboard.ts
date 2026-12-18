import { useQuery } from '@tanstack/react-query'
import { http } from '@sorark/raku/core'
import type { Dashboard } from '@/types/dashboard'

export const dashboardApi = {
  /** ホーム（自分の待ち作業・受注・請求。経営は月度粗利、売掛金は請求の部分） */
  get: () => http.get<Dashboard>('/dashboard'),
}

export const useDashboard = () =>
  useQuery({ queryKey: ['dashboard'], queryFn: dashboardApi.get, refetchOnWindowFocus: true })
