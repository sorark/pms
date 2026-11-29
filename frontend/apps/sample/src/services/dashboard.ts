import { useQuery } from '@tanstack/react-query'
import type { Schemas } from '@/api'
import { http } from '@raku/framework/core'

export interface DashboardStats {
  /** key 对应 dashboard.cards.<key> 文案（比后台的 string 更窄，便于类型安全地翻译） */
  cards: (Schemas['Card'] & { key: 'users' | 'visits' | 'orders' | 'revenue' })[]
  trend: Schemas['TrendPoint'][]
}

export const dashboardApi = {
  stats: () => http.get<DashboardStats>('/dashboard/stats'),
}

export const useDashboardStats = () =>
  useQuery({ queryKey: ['dashboard', 'stats'], queryFn: dashboardApi.stats })
