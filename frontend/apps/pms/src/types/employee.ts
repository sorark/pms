import { z } from 'zod'
import type { AssertEqual, PageParams } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import { userCreateSchema } from '@sorark/raku/system'
import type { Schemas } from '@/api'
import { codeSchema, nameSchema } from './dept'

export const EMPLOYEE_TYPES = ['regular', 'contract', 'freelance', 'partner'] as const
export const GENDERS = ['male', 'female', 'other'] as const
export const EMPLOYEE_STATUSES = ['active', 'retired'] as const

export type EmployeeType = (typeof EMPLOYEE_TYPES)[number]
export type Gender = (typeof GENDERS)[number]
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number]

/** 社員（与后台 EmployeeResponse 一致） */
export type Employee = Schemas['EmployeeResponse']

/** 全角化（半角カナ・全角英数 → NFKC）后，平假名转为片假名 */
export const toKatakana = (v: string) =>
  v
    .normalize('NFKC')
    .replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))

/** 可不填的文字：空字符串提交为 null */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, zodMsg('validation.maxLength', { count: max }))
    .transform((v) => v || null)
    .optional()

/** 可不填的格式检查：空字符串提交为 null */
const optionalPattern = (pattern: RegExp, message: Parameters<typeof zodMsg>[0], max: number) =>
  z
    .string()
    .trim()
    .overwrite((v) => v.normalize('NFKC'))
    .max(max, zodMsg('validation.maxLength', { count: max }))
    .refine((v) => !v || pattern.test(v), zodMsg(message))
    .transform((v) => v || null)
    .optional()

/** 日期（yyyy-MM-dd）或空 */
const optionalDate = z
  .string()
  .transform((v) => v || null)
  .optional()

/** 下拉框可选「-」清空：空字符串提交为 null */
const optionalId = z
  .string()
  .transform((v) => v || null)
  .optional()

/** 新增 / 编辑表单。规则与后台 EmployeeRequest 的 Bean Validation 一致 */
export const employeeFormSchema = z
  .object({
    code: codeSchema,
    type: z.enum(
      EMPLOYEE_TYPES,
      zodMsg('validation.select', () => ({ label: tr('employee.fields.type') })),
    ),
    name: nameSchema(50),
    nameKana: z
      .string()
      .trim()
      .overwrite(toKatakana)
      .min(1, zodMsg('validation.required'))
      .max(100, zodMsg('validation.maxLength', { count: 100 }))
      .regex(/^[\u30A1-\u30FC\u3000 ]+$/, zodMsg('rules.kana')),
    nameRomaji: optionalPattern(/^[A-Za-z .,'-]+$/, 'rules.romaji', 100),
    gender: z
      .enum([...GENDERS, ''])
      .transform((v) => v || null)
      .optional(),
    birthDate: optionalDate,
    deptId: optionalId,
    positionId: optionalId,
    company: optionalText(100),
    hireDate: z.string().min(1, zodMsg('validation.required')),
    retireDate: optionalDate,
    email: z
      .string()
      .trim()
      .max(254, zodMsg('validation.maxLength', { count: 254 }))
      .refine((v) => !v || z.email().safeParse(v).success, zodMsg('validation.email'))
      .transform((v) => v || null)
      .optional(),
    phone: optionalPattern(/^[0-9+() -]+$/, 'rules.phone', 20),
    /** 1234567 也可以，提交为 123-4567 */
    postalCode: z
      .string()
      .trim()
      .overwrite((v) => v.normalize('NFKC'))
      .refine((v) => !v || /^\d{3}-?\d{4}$/.test(v), zodMsg('rules.postalCode'))
      .transform((v) => (v ? `${v.slice(0, 3)}-${v.slice(-4)}` : null))
      .optional(),
    address: optionalText(200),
    nearestStation: optionalText(50),
    userId: optionalId,
    note: optionalText(500),
    version: z.number().nullable().optional(),
  })
  // 项目间检查：退職日不能早于入社日（显示在退職日下；后台同样检查）
  .refine((v) => !v.retireDate || !v.hireDate || v.retireDate >= v.hireDate, {
    ...zodMsg('employee.retireBeforeHire'),
    path: ['retireDate'],
  })
export type EmployeeFormInput = z.input<typeof employeeFormSchema>
export type EmployeeFormValues = z.output<typeof employeeFormSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _contractCheck: [
  AssertEqual<EmployeeType, Employee['type']>,
  AssertEqual<Gender, NonNullable<Employee['gender']>>,
  AssertEqual<EmployeeStatus, Employee['status']>,
  AssertEqual<EmployeeFormValues, Schemas['EmployeeRequest']>,
] = [true, true, true, true]

/** 从社員画面创建登录账号：用户名、初始密码、角色的规则与「用户管理」相同（姓名、邮箱取自社員） */
export const employeeAccountSchema = userCreateSchema
  .pick({ username: true, password: true, roleIds: true })
  .extend({ version: z.number() })
export type EmployeeAccountValues = z.output<typeof employeeAccountSchema>

export const _accountContractCheck: [
  AssertEqual<EmployeeAccountValues, Schemas['EmployeeAccountRequest']>,
] = [true]

export interface EmployeeQuery extends Partial<PageParams> {
  /** 社員コード、氏名、カナ、ローマ字、メール */
  keyword?: string
  type?: EmployeeType
  /** 包含下位部署 */
  deptId?: string
  positionId?: string
  status?: EmployeeStatus
  /** 排序 field.asc | field.desc，默认社員コード升序 */
  sort?: string
}
