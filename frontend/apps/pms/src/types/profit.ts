import type { Schemas } from '@/api'

/** 月度粗利（与后台 ProfitSummary / ProfitRow / ProfitMonth / ProfitAmounts 一致） */
export type ProfitSummary = Schemas['ProfitSummary']
export type ProfitRow = Schemas['ProfitRow']
export type ProfitMonth = Schemas['ProfitMonth']
export type ProfitAmounts = Schemas['ProfitAmounts']

/** 集計の単位：部署別（下位部署を含めて絞り込み）/ プロジェクト別 / 受注別 */
export const PROFIT_GROUPS = ['dept', 'project', 'order'] as const
export type ProfitGroup = (typeof PROFIT_GROUPS)[number]

/** 一度に集計できる月数（后台 ProfitService.MAX_MONTHS） */
export const MAX_PROFIT_MONTHS = 36

/** 検索条件（省略時は今月までの 12 か月・部署別） */
export interface ProfitQuery {
  from?: string
  to?: string
  groupBy?: ProfitGroup
  deptId?: string
  projectId?: string
}

/** マイナスの金額・率（文字列の先頭で判定、計算はしない） */
export const negative = (v: string) => v.startsWith('-')
