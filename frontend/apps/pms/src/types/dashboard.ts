import type { Schemas } from '@/api'

/** ホーム（与后台 DashboardResponse 一致）。権限のない部分は null */
export type Dashboard = Schemas['DashboardResponse']
export type MySummary = NonNullable<Dashboard['me']>
export type OrderSummary = NonNullable<Dashboard['orders']>
export type BillingSummary = NonNullable<Dashboard['billing']>
