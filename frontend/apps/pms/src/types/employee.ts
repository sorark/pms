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

/** 正社員・契約社員（自社所属。所属会社なし） */
export const isInternal = (type: string | undefined) => type === 'regular' || type === 'contract'

/** 社員（与后台 EmployeeResponse 一致） */
export type Employee = Schemas['EmployeeResponse']

/** 全角化（半角カナ・全角英数 → NFKC）后，平假名转为片假名 */
export const toKatakana = (v: string) =>
  v
    .normalize('NFKC')
    .replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))

/** 可不填的文字：空字符串提交为 null */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, zodMsg('validation.maxLength', { count: max }))
    .transform((v) => v || null)
    .optional()

/** 可不填的格式检查：空字符串提交为 null */
export const optionalPattern = (
  pattern: RegExp,
  message: Parameters<typeof zodMsg>[0],
  max: number,
) =>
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
export const optionalId = z
  .string()
  .transform((v) => v || null)
  .optional()

type Flat<T> = { [K in keyof T]: T[K] }

/** 新建社員时同时创建的登录账号（姓名、邮箱、电话取自社員） */
const newAccountSchema = userCreateSchema.pick({ username: true, password: true, roleIds: true })

/** 氏名・生年月日・性別（社員编辑、本人的变更申请共用） */
const profileFields = {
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
}

/** 联系方式（社員编辑、本人的マイページ共用） */
const contactFields = {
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
}

/** 新增 / 编辑表单。规则与后台 EmployeeRequest 的 Bean Validation 一致 */
export const employeeFormSchema = z
  .object({
    code: codeSchema,
    type: z.enum(
      EMPLOYEE_TYPES,
      zodMsg('validation.select', () => ({ label: tr('employee.fields.type') })),
    ),
    ...profileFields,
    deptId: optionalId,
    positionId: optionalId,
    /** 所属会社：協力会社の取引先 ID（BP・個人事業主。正社員・契約社員は保存時に null） */
    partnerId: optionalId,
    hireDate: z.string().min(1, zodMsg('validation.required')),
    retireDate: optionalDate,
    email: z
      .string()
      .trim()
      .max(254, zodMsg('validation.maxLength', { count: 254 }))
      .refine((v) => !v || z.email().safeParse(v).success, zodMsg('validation.email'))
      .transform((v) => v || null)
      .optional(),
    ...contactFields,
    userId: optionalId,
    note: optionalText(500),
    version: z.number().nullable().optional(),
    /** 新建时同时创建登录账号（画面上的开关，不提交） */
    createAccount: z.boolean().optional(),
    /** createAccount 时校验并提交，否则提交 null */
    account: z
      .object({ username: z.string(), password: z.string(), roleIds: z.array(z.string()) })
      .optional(),
  })
  // 项目间检查：退職日不能早于入社日（显示在退職日下；后台同样检查）
  .refine((v) => !v.retireDate || !v.hireDate || v.retireDate >= v.hireDate, {
    ...zodMsg('employee.retireBeforeHire'),
    path: ['retireDate'],
  })
  // 同时创建账号时：用户名、初始密码的规则与「用户管理」相同，错误显示在各项下
  .superRefine((v, ctx) => {
    if (!v.createAccount) return
    const r = newAccountSchema.safeParse(v.account ?? {})
    r.error?.issues.forEach((issue) =>
      ctx.addIssue({ ...issue, path: ['account', ...issue.path] } as Parameters<
        typeof ctx.addIssue
      >[0]),
    )
  })
  .transform(
    ({
      createAccount,
      account,
      ...rest
    }): Flat<typeof rest & { account?: z.output<typeof newAccountSchema> | null }> => ({
      ...rest,
      // 正社員・契約社員は自社所属：所属会社は入力欄を隠し、保存しない（后台同样处理）
      partnerId: isInternal(rest.type) ? null : rest.partnerId,
      account: createAccount && account ? newAccountSchema.parse(account) : null,
    }),
  )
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
  /** 所属会社（取引先） */
  partnerId?: string
  /** 排序 field.asc | field.desc，默认社員コード升序 */
  sort?: string
}

/** マイページ：本人的社員信息（GET /me/employee） */
export type MyEmployee = Schemas['MyEmployeeResponse']

/** 本人在マイページ直接修改的联系方式（修改后通知有社員编辑权限的人） */
export const myContactSchema = z.object({ ...contactFields, version: z.number() })
export type MyContactValues = z.output<typeof myContactSchema>

export const _myContractCheck: [
  AssertEqual<MyContactValues, Schemas['MyContactRequest']>,
  AssertEqual<MyEmployee['type'], EmployeeType>,
] = [true, true]

/** 申请理由（可不填） */
const reasonSchema = optionalText(500)

/** 氏名等变更申请（承认后反映）。规则与社員编辑相同 */
export const profileChangeSchema = z.object({ ...profileFields, reason: reasonSchema })
export type ProfileChangeValues = z.output<typeof profileChangeSchema>
export type ProfileChangeInput = z.input<typeof profileChangeSchema>

/** 申请内容（承认画面），与后台 ProfileChange 一致 */
export type ProfileChange = Schemas['ProfileChangeRequest'] & { employeeId: string }
/** 申请时的当前值 */
export type ProfileSnapshot = Omit<Schemas['ProfileChangeRequest'], 'reason'>

export const _profileChangeContract: [
  AssertEqual<ProfileChangeValues, Schemas['ProfileChangeRequest']>,
] = [true]
