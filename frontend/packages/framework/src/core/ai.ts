import { useQuery } from '@tanstack/react-query'
import { http } from './request'

/** 当前用户能使用的 AI 功能（后台 raku-ai，GET /api/ai/settings） */
export interface AiSettings {
  /** 粘贴内容填表 */
  formFill: boolean
  /** 对话（AI 助手） */
  chat: boolean
  /** 自然语言筛选 */
  search: boolean
  /** 报告草稿 */
  report: boolean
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
  /**
   * 只用于自然语言筛选：业务系统定义的条件式的写法（可用的项目等）。
   * 项目表达不了的条件由 AI 按此写成条件式（由业务系统的一览接口检查并执行）
   */
  expression?: string
}

export interface AiFormFillResponse {
  /** 读取到的值（项目名 → 值）。没有读取到的项目不包含在内 */
  values: Record<string, unknown>
  /** 只用于自然语言筛选：项目表达不了的条件（请求中有 expression 时） */
  expression?: { label: string; value: string } | null
  /** 只用于自然语言筛选：没能转换为条件的部分 */
  unmatched?: string | null
}

export interface AiFormFillRowsResponse {
  /** 读取到的记录（每条为项目名 → 值，没有读取到的项目不包含在内），按材料中的顺序 */
  rows: Record<string, unknown>[]
}

export interface AiChatMessage {
  role: 'user' | 'assistant'
  /** AI 的回答原样保存（姓名为代号 [[P:...]]），下次提问时原样带回 */
  content: string
}

/** 当前用户可以打开的画面（AI 回答「在哪里操作」时给出链接） */
export interface AiChatScreen {
  title: string
  path: string
}

export interface AiChatRequest {
  /** 对话（最后一条是用户的新问题） */
  messages: AiChatMessage[]
  screens?: AiChatScreen[]
}

/** 提案中的一项变更（修改前没有时 before 为空） */
export interface AiChange {
  label: string
  before?: string | null
  after: string
}

/** AI 提出的修改：用户确认后才执行（aiApi.executeAction） */
export interface AiChatProposal {
  action: string
  title: string
  changes: AiChange[]
  /** 执行时原样发送的参数（含乐观锁的 version） */
  params: Record<string, unknown>
}

/** 回答中的图表：数字来自后台的统计结果（不是 AI 生成的） */
export interface AiChatChart {
  title: string
  unit?: string | null
  categories: string[]
  series: AiChatSeries[]
}

export interface AiChatSeries {
  name: string
  /** 与 categories 一一对应（数值为字符串），null 为没有数据 */
  values: (string | null)[]
}

export interface AiChatResponse {
  /** 回答（纯文字，链接为 [文字](/路径)，姓名为代号） */
  content: string
  /** 回答中的代号 → 姓名（只用于显示，姓名不发给 AI） */
  names: Record<string, string>
  /** 本次回答中的修改提案 */
  proposals: AiChatProposal[]
  /** 回答中 [[chart:ID]] 对应的图表 */
  charts: Record<string, AiChatChart>
  /** 回答时工具执行的查询（如 SQL），供用户确认数字的来源 */
  queries: AiChatQuery[]
}

/** 工具执行的查询 */
export interface AiChatQuery {
  /** 查询的目的 */
  title: string
  /** 执行的查询（SQL 等） */
  query: string
}

export interface AiActionResult {
  /** 执行结果（已翻译） */
  message: string
}

/** AI 读取需要一些时间（图片、PDF 更久），不用通常的 15 秒超时 */
const AI_TIMEOUT = 120_000

export const aiApi = {
  // 没有引入 raku-ai 的后台返回 404：当作不可用，不提示错误
  settings: () => http.get<AiSettings>('/ai/settings', undefined, { showError: false }),
  /** 从文字（和图片、PDF、Excel）中读取各项目的值。只返回结果，不保存任何数据 */
  formFill: (request: AiFormFillRequest, file?: File) => {
    const body = new FormData()
    body.append('request', new Blob([JSON.stringify(request)], { type: 'application/json' }))
    if (file) body.append('file', file)
    return http.post<AiFormFillResponse>('/ai/form-fill', undefined, { body, timeout: AI_TIMEOUT })
  },
  /**
   * 读取多行（明细行）：从文字（和图片、PDF、Excel）中读取重复的记录（如作业报告书的每一天）。
   * fields 是每行的项目。只返回结果，不保存任何数据（附件也不保存）
   */
  fillRows: (request: AiFormFillRequest, file?: File) => {
    const body = new FormData()
    body.append('request', new Blob([JSON.stringify(request)], { type: 'application/json' }))
    if (file) body.append('file', file)
    return http.post<AiFormFillRowsResponse>('/ai/form-fill/rows', undefined, {
      body,
      timeout: AI_TIMEOUT,
    })
  },
  /** 自然语言筛选：从一句话读取列表的筛选条件（项目名 → 值）。只返回条件，不查询数据 */
  search: (request: AiFormFillRequest) =>
    http.post<AiFormFillResponse>('/ai/search', request, { timeout: AI_TIMEOUT }),
  /** 执行用户确认的提案（提案后数据被他人修改时为 409） */
  executeAction: (proposal: Pick<AiChatProposal, 'action' | 'params'>) =>
    http.post<AiActionResult>(
      `/ai/actions/${encodeURIComponent(proposal.action)}`,
      proposal.params,
      { showError: false },
    ),
  /** 对话：回答关于系统中数据的问题（只能查询）。对话不保存在服务器 */
  chat: (request: AiChatRequest) =>
    http.post<AiChatResponse>('/ai/chat', request, { timeout: AI_TIMEOUT, showError: false }),
}

/** AI 功能是否可用（未启用、没有权限时为 false，不显示 AI 相关的按钮） */
export function useAiSettings(): AiSettings {
  const { data } = useQuery({
    queryKey: ['settings', 'ai'],
    queryFn: () => aiApi.settings(),
    staleTime: Infinity,
    retry: false,
  })
  return {
    formFill: data?.formFill ?? false,
    chat: data?.chat ?? false,
    search: data?.search ?? false,
    report: data?.report ?? false,
  }
}
