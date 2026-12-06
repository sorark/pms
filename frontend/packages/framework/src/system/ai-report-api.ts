import { http } from '../core/request'
import type { Job } from './types'

export const aiReportApi = {
  /**
   * 提交 AI 报告草稿（后台 AiReport，type 为报告种类）。作为后台任务生成：
   * 任务中心显示进度，完成时通知，结果为 Markdown 文件
   */
  submit: (type: string, params?: Record<string, unknown>) =>
    http.post<Job>(`/ai/reports/${encodeURIComponent(type)}`, params ?? {}),
}
