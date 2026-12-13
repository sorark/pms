import { createCrudHooks, http, type PageResult } from '@sorark/raku/core'
import type { Option, RemoteOptions } from '@sorark/raku/pro'
import { useQuery } from '@tanstack/react-query'
import type { Schemas } from '@/api'
import type { Project, ProjectFormValues, ProjectQuery } from '@/types/project'

/** プロジェクトの実績（作業時間・経費。権限のない部分は null） */
export type ProjectActuals = Schemas['ProjectActuals']

export const projectsApi = {
  list: (query: ProjectQuery) => http.get<PageResult<Project>>('/projects', query),
  /** 不存在（已删除、链接错误）时由画面显示提示，不弹出错误 */
  detail: (id: string) => http.get<Project>(`/projects/${id}`, undefined, { showError: false }),
  create: (data: ProjectFormValues) => http.post<Project>('/projects', data),
  update: (id: string, data: ProjectFormValues) => http.put<Project>(`/projects/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/projects/${id}`, { searchParams: { version } }),
  actuals: (id: string) => http.get<ProjectActuals>(`/projects/${id}/actuals`),
}

export const useProjectActuals = (id: string) =>
  useQuery({ queryKey: ['projects', id, 'actuals'], queryFn: () => projectsApi.actuals(id) })

export const projectHooks = createCrudHooks('projects', projectsApi)

const projectOption = (p: Project): Option => ({
  value: p.id,
  code: p.number,
  label: p.name,
})

/**
 * 受注の所属プロジェクトを選ぶ可搜索下拉框：顧客のあるプロジェクト（社内以外）で、完了・失注以外。
 * 値はプロジェクト ID、表示は「番号 + 名称」
 */
export const orderProjectRemoteOptions: RemoteOptions = {
  queryKey: ['projects', 'options', 'order'],
  search: (keyword, signal) =>
    http
      .get<PageResult<Project>>(
        '/projects',
        { keyword, pageSize: 20 },
        { signal, showError: false },
      )
      .then((r) =>
        r.list
          .filter((p) => p.type !== 'internal' && p.status !== 'completed' && p.status !== 'lost')
          .map(projectOption),
      ),
  resolve: (id, signal) =>
    http
      .get<Project>(`/projects/${id}`, undefined, { signal, showError: false })
      .then(projectOption),
}

/** 筛选用：全部プロジェクト */
export const projectRemoteOptions: RemoteOptions = {
  queryKey: ['projects', 'options', 'all'],
  search: (keyword, signal) =>
    http
      .get<PageResult<Project>>(
        '/projects',
        { keyword, pageSize: 20 },
        { signal, showError: false },
      )
      .then((r) => r.list.map(projectOption)),
  resolve: orderProjectRemoteOptions.resolve,
}
