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
}
