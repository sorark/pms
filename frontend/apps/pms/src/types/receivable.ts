import type { Schemas } from '@/api'

/** 売掛金残高（与后台 ReceivableSummary / ReceivableRow / Aging 一致） */
export type ReceivableSummary = Schemas['ReceivableSummary']
export type ReceivableRow = Schemas['ReceivableRow']
export type Aging = Schemas['Aging']

/** 年齢区分（支払期限からの経過日数）。表示順 */
export const AGING_BUCKETS = ['notDue', 'overdue30', 'overdue60', 'overdueOver60'] as const
export type AgingBucket = (typeof AGING_BUCKETS)[number]
