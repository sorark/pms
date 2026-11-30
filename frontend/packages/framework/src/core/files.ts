import { toast } from 'sonner'
import { tr } from '../i18n/translate'
import { API_BASE, ApiError, apiErrorFrom, authHeaders, http } from './request'

/** 文件信息（后台 raku-system /api/files） */
export interface FileInfo {
  id: string
  name: string
  contentType: string
  size: number
  uploadedBy?: string | null
  createdAt: string
}

export const filesApi = {
  get: (id: string) => http.get<FileInfo>(`/files/${id}`),
  /** 批量查询（业务数据保存的是文件 ID 列表） */
  list: (ids: string[]) =>
    ids.length
      ? http.get<FileInfo[]>(`/files?${ids.map((id) => `ids=${encodeURIComponent(id)}`).join('&')}`)
      : Promise.resolve([]),
  remove: (id: string) => http.delete<void>(`/files/${id}`),
  /** 下载并让浏览器保存（接口需要登录凭证，不能用普通链接） */
  async download(id: string, name: string) {
    const blob = await http.blob(`/files/${id}/content`)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}

/**
 * 上传一个文件，可获取上传进度（0-100）。失败时 reject ApiError（默认已 toast）。
 * 使用 XMLHttpRequest：fetch 目前无法可靠地报告上传进度。
 */
export function uploadFile(
  file: File,
  options: { onProgress?: (percent: number) => void; showError?: boolean } = {},
): Promise<FileInfo> {
  const { onProgress, showError = true } = options
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API_BASE}/files`)
    for (const [k, v] of Object.entries(authHeaders())) xhr.setRequestHeader(k, v)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100))
    }
    const fail = (err: ApiError) => {
      if (showError && err.status !== 401 && !err.fieldErrors)
        toast.error(err.message, { id: err.message })
      reject(err)
    }
    xhr.onload = () => {
      let body: unknown
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        body = null
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as FileInfo)
      else fail(apiErrorFrom(xhr.status, body))
    }
    xhr.onerror = () => fail(new ApiError(tr('errors.network'), 0))
    const form = new FormData()
    form.append('file', file)
    xhr.send(form)
  })
}

export const formatFileSize = (b: number) =>
  b < 1024
    ? `${b} B`
    : b < 1024 ** 2
      ? `${(b / 1024).toFixed(1)} KB`
      : `${(b / 1024 ** 2).toFixed(1)} MB`
