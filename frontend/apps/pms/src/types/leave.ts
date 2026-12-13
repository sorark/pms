import { z } from 'zod'
import type { AssertEqual, PageParams } from '@sorark/raku/core'
import { zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'

/** 年休（年次有給休暇）：付与は入社日から自動（auto）と人事の手動（manual）、取得は作業表の年休・半休 */
export type LeaveRow = Schemas['LeaveRow']
export type LeaveDetail = Schemas['LeaveDetail']
export type LeaveGrant = Schemas['LeaveGrantResponse']
export type LeaveBalance = Schemas['LeaveBalance']

export interface LeaveQuery extends Partial<PageParams> {
  deptId?: string
  /** 社員コード・氏名・カナ */
  keyword?: string
}

/** 付与の追加・調整。规则与后台 LeaveGrantRequest 一致（0.5〜40 日、0.5 日単位） */
export const leaveGrantSchema = z.object({
  grantDate: z.string().min(1, zodMsg('validation.required')),
  days: z.coerce
    .number<string | number>()
    .min(0.5, zodMsg('leave.daysRange'))
    .max(40, zodMsg('leave.daysRange'))
    .refine((v) => Number.isInteger(v * 2), zodMsg('leave.halfDay'))
    .transform(String),
  note: z
    .string()
    .trim()
    .max(200, zodMsg('validation.maxLength', { count: 200 }))
    .transform((v): string | null => v || null)
    .optional(),
  version: z.number().nullable().optional(),
})
export type LeaveGrantValues = z.output<typeof leaveGrantSchema>

export const _leaveContract: [AssertEqual<LeaveGrantValues, Schemas['LeaveGrantRequest']>] = [true]
