import type { Schemas } from '@/api'

/** ホーム（与后台 DashboardResponse 一致）。社員でなければ me は null */
export type Dashboard = Schemas['DashboardResponse']
export type MySummary = NonNullable<Dashboard['me']>
