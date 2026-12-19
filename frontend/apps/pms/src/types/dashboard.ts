import type { Schemas } from '@/api'

/** ホーム（与后台 DashboardResponse 一致）。権限のない部分は null */
export type Dashboard = Schemas['DashboardResponse']
export type MySummary = NonNullable<Dashboard['me']>
export type OrderSummary = NonNullable<Dashboard['orders']>
export type BillingSummary = NonNullable<Dashboard['billing']>

/** 時間・日数の表示：小数点以下の末尾の 0 を省く（"160.50" → "160.5"、"0.00" → "0"） */
export const trimDecimal = (v: string) => (v.includes('.') ? v.replace(/\.?0+$/, '') || '0' : v)
