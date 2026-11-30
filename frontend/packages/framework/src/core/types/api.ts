/**
 * 创建 / 更新信息（后台 AuditableEntity 自动填写）。业务实体类型由 OpenAPI 生成时已包含这些字段，
 * 框架的系统管理类型（用户、角色、部门）通过 extends 使用。操作人为空表示系统处理（如初始化数据）。
 */
export interface AuditFields {
  createdAt: string
  createdByName?: string | null
  updatedAt: string
  updatedByName?: string | null
}

/** 分页请求参数 */
export interface PageParams {
  page: number
  pageSize: number
}

/** 分页响应 */
export interface PageResult<T> {
  list: T[]
  total: number
  page: number
  pageSize: number
}

/** 后端错误响应体 */
export interface ApiErrorBody {
  message: string
  code?: string | number
  /** 校验失败时各字段的错误（字段名 → 信息） */
  fieldErrors?: Record<string, string>
}
