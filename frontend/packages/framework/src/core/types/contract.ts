/**
 * 编译期断言：两个类型完全一致，否则报错。
 * 用于检查前端常量 / 表单类型与后台契约（OpenAPI 生成的类型）是否同步。
 * @example export const _check: AssertEqual<UserRole, Schemas['User']['role']> = true
 */
export type AssertEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : never
