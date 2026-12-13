import { z } from 'zod'
import {
  optionalAmountSchema,
  refineAmountScale,
  type AssertEqual,
  type PageParams,
} from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { nameSchema } from './dept'
import { optionalId, optionalText } from './employee'

export const PROJECT_TYPES = ['ses', 'development', 'maintenance', 'internal'] as const
export const PROJECT_STATUSES = ['proposal', 'active', 'completed', 'lost'] as const
export type ProjectType = (typeof PROJECT_TYPES)[number]
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

/** プロジェクト（与后台 ProjectResponse 一致） */
export type Project = Schemas['ProjectResponse']

const requiredId = (field: Parameters<typeof tr>[0]) =>
  z.string(zodMsg('validation.required')).min(
    1,
    zodMsg('validation.select', () => ({ label: tr(field) })),
  )

/** 新增 / 编辑表单。规则与后台 ProjectRequest 一致（番号は自動採番。社内プロジェクトは顧客なし） */
export const projectFormSchema = z
  .object({
    name: nameSchema(200),
    type: z.enum(
      PROJECT_TYPES,
      zodMsg('validation.select', () => ({ label: tr('project.fields.type') })),
    ),
    status: z.enum(
      PROJECT_STATUSES,
      zodMsg('validation.select', () => ({ label: tr('project.fields.status') })),
    ),
    partnerId: optionalId,
    deptId: requiredId('project.fields.dept'),
    managerId: requiredId('project.fields.manager'),
    startDate: z.string().min(1, zodMsg('validation.required')),
    endDate: z
      .string()
      .transform((v) => v || null)
      .optional(),
    note: optionalText(1000),
    version: z.number().nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type !== 'internal' && !v.partnerId)
      ctx.addIssue({
        code: 'custom',
        path: ['partnerId'],
        message: tr('validation.select', { label: tr('project.fields.partner') }),
      })
    if (v.endDate && v.startDate && v.endDate < v.startDate)
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: tr('order.endBeforeStart') })
  })
  // 社内プロジェクトは顧客を持たない（后台 normalized() と同じ）
  .transform((v) => (v.type === 'internal' ? { ...v, partnerId: null } : v))

export type ProjectFormInput = z.input<typeof projectFormSchema>
export type ProjectFormValues = z.output<typeof projectFormSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _projectContract: [
  AssertEqual<ProjectType, Project['type']>,
  AssertEqual<ProjectStatus, Project['status']>,
  AssertEqual<ProjectFormValues, Schemas['ProjectRequest']>,
] = [true, true, true]

export interface ProjectQuery extends Partial<PageParams> {
  /** 番号・名称・顧客名・責任者 */
  keyword?: string
  type?: ProjectType
  status?: ProjectStatus
  partnerId?: string
  deptId?: string
  managerId?: string
  /** 排序 field.asc | field.desc，默认番号降順 */
  sort?: string
}

/** 「番号 名称」 */
export const projectLabel = (p?: { code?: string | null; name: string } | null) =>
  p ? [p.code, p.name].filter(Boolean).join(' ') : '-'

/** 予算と実績（粗利の参照権限）。金額・割合は後台で計算する */
export type ProjectBudget = Schemas['ProjectBudget']

/** 予算の設定。规则与后台 ProjectBudgetRequest 一致（空 = 未設定） */
export const projectBudgetFormSchema = z
  .object({
    sales: optionalAmountSchema(),
    cost: optionalAmountSchema(),
    hours: optionalAmountSchema(),
    currency: z.string().nullable().optional(),
    /** プロジェクトの版本号 */
    version: z.number(),
  })
  .superRefine(refineAmountScale('sales', 'currency'))
  .superRefine(refineAmountScale('cost', 'currency'))

export type ProjectBudgetFormInput = z.input<typeof projectBudgetFormSchema>
export type ProjectBudgetFormValues = z.output<typeof projectBudgetFormSchema>

export const _projectBudgetContract: [
  AssertEqual<ProjectBudgetFormValues, Schemas['ProjectBudgetRequest']>,
] = [true]
