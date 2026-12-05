import { useQuery } from '@tanstack/react-query'
import { http } from './request'

/** 当前用户能使用的 AI 功能（后台 raku-ai，GET /api/ai/settings） */
export interface AiSettings {
  /** 粘贴内容填表 */
  formFill: boolean
}

/** 要填写的项目的值的种类（与后台 FormFillDtos.FieldKind 对应） */
export type AiFieldKind = 'text' | 'number' | 'amount' | 'date' | 'boolean' | 'select'

export interface AiFormField {
  name: string
  label?: string
  kind: AiFieldKind
  description?: string
  options?: { value: string; label?: string }[]
}

export interface AiFormFillRequest {
  fields: AiFormField[]
  /** 粘贴的文字（可以只附加文件） */
  text?: string
  /** 表单的说明（如「客户信息」），帮助 AI 理解内容 */
  context?: string
}

export interface AiFormFillResponse {
  /** 读取到的值（项目名 → 值）。没有读取到的项目不包含在内 */
  values: Record<string, unknown>
}

/** AI 读取需要一些时间（图片、PDF 更久），不用通常的 15 秒超时 */
const AI_TIMEOUT = 120_000

export const aiApi = {
  // 没有引入 raku-ai 的后台返回 404：当作不可用，不提示错误
  settings: () => http.get<AiSettings>('/ai/settings', undefined, { showError: false }),
  /** 从文字（和图片、PDF）中读取各项目的值。只返回结果，不保存任何数据 */
  formFill: (request: AiFormFillRequest, file?: File) => {
    const body = new FormData()
    body.append('request', new Blob([JSON.stringify(request)], { type: 'application/json' }))
    if (file) body.append('file', file)
    return http.post<AiFormFillResponse>('/ai/form-fill', undefined, { body, timeout: AI_TIMEOUT })
  },
}

/** AI 功能是否可用（未启用、没有权限时为 false，不显示 AI 相关的按钮） */
export function useAiSettings(): AiSettings {
  const { data } = useQuery({
    queryKey: ['settings', 'ai'],
    queryFn: () => aiApi.settings(),
    staleTime: Infinity,
    retry: false,
  })
  return { formFill: data?.formFill ?? false }
}
