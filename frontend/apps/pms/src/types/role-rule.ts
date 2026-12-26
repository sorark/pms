import { z } from 'zod'
import type { AssertEqual } from '@sorark/raku/core'
import { zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { EMPLOYEE_TYPES } from './employee'

/** 権限ルール（与后台 RoleRuleResponse 一致）：部署 × 役職 × 社員種別 → 角色 */
export type RoleRule = Schemas['RoleRuleResponse']
/** ルールの対象者（ログインユーザーが紐付いた在籍中の社員） */
export type RuleMember = Schemas['RuleMember']
/** 部署・役職・社員種別から自動で付与されるロール */
export type MatchedRole = Schemas['MatchedRole']
export type RuleConditions = Schemas['RuleConditionsRequest']

/** 空字符串（未选择）→ null */
const optionalId = z
  .string()
  .nullable()
  .optional()
  .transform((v) => v || null)

export const roleRuleFormSchema = z
  .object({
    deptId: optionalId,
    includeChildren: z.boolean(),
    positionId: optionalId,
    positionAndAbove: z.boolean(),
    employeeTypes: z.array(z.enum(EMPLOYEE_TYPES)),
    roleId: z.string().min(1, zodMsg('validation.required')),
    note: z
      .string()
      .trim()
      .max(200, zodMsg('validation.maxLength', { count: 200 }))
      .transform((v) => v || null),
    version: z.number().nullable().optional(),
  })
  // 条件なしのルールは不可（后台 error.roleRuleEmpty）。不属于某一项：显示在表单上方
  .refine(
    (v) => !!v.deptId || !!v.positionId || v.employeeTypes.length > 0,
    zodMsg('roleRule.conditionRequired'),
  )
export type RoleRuleFormInput = z.input<typeof roleRuleFormSchema>
export type RoleRuleFormValues = z.output<typeof roleRuleFormSchema>

type Req = Schemas['RoleRuleRequest']
export const _contractCheck: [
  AssertEqual<
    Omit<RoleRuleFormValues, 'deptId' | 'positionId' | 'employeeTypes' | 'note'>,
    Omit<Req, 'deptId' | 'positionId' | 'employeeTypes' | 'note'>
  >,
  AssertEqual<RoleRuleFormValues['employeeTypes'], NonNullable<Req['employeeTypes']>>,
  // 表单值必须能直接作为请求发送
  RoleRuleFormValues extends Req ? true : false,
] = [true, true, true]
