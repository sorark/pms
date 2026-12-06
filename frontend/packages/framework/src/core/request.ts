import ky, { HTTPError, type Options } from 'ky'
import { toast } from 'sonner'
import i18n from 'i18next'
import { tr } from '../i18n/translate'
import { getAuth } from './stores/auth'
import type { ApiErrorBody } from './types/api'

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string | number,
    /** 后台校验失败时各字段的错误信息（字段名 → 已翻译的信息），表单会显示在对应字段下 */
    public fieldErrors?: Record<string, string>,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

const client = ky.create({
  // prefix 拼在路径前；baseUrl 让相对地址在 Node/测试环境也能解析（fetch 不接受相对 URL）
  prefix: API_BASE_URL,
  baseUrl: location.origin,
  timeout: 15_000,
  retry: 0,
  hooks: {
    beforeRequest: [
      ({ request }) => {
        const token = getAuth().token
        if (token) request.headers.set('Authorization', `Bearer ${token}`)
        // 让后端返回对应语言的错误信息
        request.headers.set('Accept-Language', i18n.resolvedLanguage ?? i18n.language)
      },
    ],
  },
})

/** 401 时的跳转逻辑，由 router 注入（避免 request 层依赖路由，也方便测试替换） */
let onUnauthorized = () => {
  const redirect = encodeURIComponent(location.pathname + location.search)
  if (!location.pathname.startsWith('/login')) location.href = `/login?redirect=${redirect}`
}
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler
}

/** 是否为乐观锁冲突（数据已被他人修改，后台返回 409 error.optimisticLock） */
export const isOptimisticLockError = (e: unknown) =>
  e instanceof ApiError && e.code === 'error.optimisticLock'

/** 由响应状态和响应体生成 ApiError；401 时退出登录并跳转（XHR 上传等非 ky 请求也使用） */
export function apiErrorFrom(status: number, body: unknown): ApiError {
  const data: Partial<ApiErrorBody> = body && typeof body === 'object' ? (body as ApiErrorBody) : {}
  // 登录状态下才退出并跳转：已退出时（不需要登录的页面、退出前发出的请求）的 401 不跳转
  if (status === 401 && getAuth().token) {
    getAuth().logout()
    onUnauthorized()
  }
  const fieldErrors =
    data.fieldErrors && Object.keys(data.fieldErrors).length ? data.fieldErrors : undefined
  return new ApiError(
    data.message || tr('errors.requestFailed', { status }),
    status,
    data.code,
    fieldErrors,
  )
}

/** 统一的错误转换：401 退出登录，其他错误转为 ApiError */
async function toApiError(error: unknown): Promise<ApiError> {
  // ky 2 已预先解析响应体到 error.data（非 JSON 时为字符串）
  if (error instanceof HTTPError) return apiErrorFrom(error.response.status, error.data)
  if (error instanceof Error && error.name === 'TimeoutError')
    return new ApiError(tr('errors.timeout'), 0)
  return new ApiError(error instanceof Error ? error.message : tr('errors.network'), 0)
}

export interface RequestOptions extends Options {
  /** 出错时是否自动 toast，默认 true */
  showError?: boolean
}

async function request<T>(
  method: string,
  url: string,
  options: RequestOptions = {},
  read: (res: Response) => Promise<T> = (res) => res.json() as Promise<T>,
): Promise<T> {
  const { showError = true, ...rest } = options
  try {
    const res = await client(url, { method, ...rest })
    if (res.status === 204) return undefined as T
    return await read(res)
  } catch (e) {
    // 主动取消（React Query 取消过期查询、组件卸载等）不是错误，不提示，原样抛出
    if (rest.signal?.aborted) throw e
    const err = await toApiError(e)
    // 字段级错误由表单显示在字段下（见 SchemaForm），这里不再弹出
    // id 相同的提示只显示一个（查询失败重试时不重复弹出）
    if (showError && err.status !== 401 && !err.fieldErrors)
      toast.error(err.message, { id: err.message })
    throw err
  }
}

type Query = Record<string, string | number | boolean | undefined | null>

/** 去掉 undefined / 空字符串，避免拼到 URL 上 */
function cleanQuery(query?: Query) {
  if (!query) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') out[k] = String(v)
  }
  return out
}

export const http = {
  get: <T>(url: string, query?: object, opts?: RequestOptions) =>
    request<T>('get', url, { searchParams: cleanQuery(query as Query), ...opts }),
  post: <T>(url: string, json?: unknown, opts?: RequestOptions) =>
    request<T>('post', url, { json, ...opts }),
  put: <T>(url: string, json?: unknown, opts?: RequestOptions) =>
    request<T>('put', url, { json, ...opts }),
  patch: <T>(url: string, json?: unknown, opts?: RequestOptions) =>
    request<T>('patch', url, { json, ...opts }),
  delete: <T>(url: string, opts?: RequestOptions) => request<T>('delete', url, opts),
  /** 以二进制下载（带登录凭证），如文件内容 */
  blob: (url: string, opts?: RequestOptions) =>
    request<Blob>('get', url, opts, (res) => res.blob()),
}

/** 接口前缀（VITE_API_BASE_URL，默认 /api） */
export const API_BASE = API_BASE_URL

/** 业务请求统一附带的请求头（登录凭证、语言） */
export function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Accept-Language': i18n.resolvedLanguage ?? i18n.language,
  }
  const token = getAuth().token
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}
