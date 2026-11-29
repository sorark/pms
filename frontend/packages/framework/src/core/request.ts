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
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

const client = ky.create({
  // prefix 拼在路径前；baseUrl 让相对地址在 Node/测试环境也能解析（fetch 不接受相对 URL）
  prefix: import.meta.env.VITE_API_BASE_URL || '/api',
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

/** 统一的错误转换：401 退出登录，其他错误转为 ApiError */
async function toApiError(error: unknown): Promise<ApiError> {
  if (error instanceof HTTPError) {
    const status = error.response.status
    // ky 2 已预先解析响应体到 error.data（非 JSON 时为字符串）
    const body: Partial<ApiErrorBody> =
      error.data && typeof error.data === 'object' ? (error.data as ApiErrorBody) : {}
    if (status === 401) {
      getAuth().logout()
      onUnauthorized()
    }
    return new ApiError(body.message || tr('errors.requestFailed', { status }), status, body.code)
  }
  if (error instanceof Error && error.name === 'TimeoutError')
    return new ApiError(tr('errors.timeout'), 0)
  return new ApiError(error instanceof Error ? error.message : tr('errors.network'), 0)
}

export interface RequestOptions extends Options {
  /** 出错时是否自动 toast，默认 true */
  showError?: boolean
}

async function request<T>(method: string, url: string, options: RequestOptions = {}): Promise<T> {
  const { showError = true, ...rest } = options
  try {
    const res = await client(url, { method, ...rest })
    if (res.status === 204) return undefined as T
    return (await res.json()) as T
  } catch (e) {
    const err = await toApiError(e)
    if (showError && err.status !== 401) toast.error(err.message)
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
}
