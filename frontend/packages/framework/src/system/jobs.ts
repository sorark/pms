import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query'
import { useEffect } from 'react'
import { toast } from 'sonner'
import { filesApi } from '../core/files'
import { http } from '../core/request'
import type { PageResult } from '../core/types/api'
import { tr } from '../i18n/translate'
import { isJobActive, type Job, type JobQuery, type JobStatus, type RecentJobs } from './types'

export const jobsApi = {
  list: (query: JobQuery) => http.get<PageResult<Job>>('/jobs', query),
  /** 任务中心：自己的未结束件数与最近的任务 */
  recent: () => http.get<RecentJobs>('/jobs/recent'),
  detail: (id: string) => http.get<Job>(`/jobs/${id}`),
  cancel: (id: string) => http.post<Job>(`/jobs/${id}/cancel`),
}

export const JOB_KEYS = {
  all: ['jobs'] as const,
  recent: ['jobs', 'recent'] as const,
  list: (q: JobQuery) => ['jobs', 'list', q] as const,
}

/** 有未结束的任务时每 2 秒刷新，否则每 30 秒（其他标签页、定时任务提交的任务也能及时看到） */
const ACTIVE_INTERVAL = 2_000
const IDLE_INTERVAL = 30_000

/** 已知的任务状态：状态从未结束变为结束时通知（跨组件共享，页面刷新后重新开始） */
const known = new Map<string, JobStatus>()

/** 提交后立即登记：即使在下次刷新前就已结束，也会通知 */
export function watchJob(job: Job) {
  known.set(job.id, job.status)
}

/** 通知刚结束的任务，返回是否有任务结束 */
function notifyFinished(jobs: Job[]) {
  let finished = false
  for (const job of jobs) {
    const before = known.get(job.id)
    known.set(job.id, job.status)
    // 首次看到（页面刚打开）或状态没有从未结束变为结束：不通知
    if (!before || !isJobActive({ status: before }) || isJobActive(job)) continue
    finished = true
    if (job.status === 'succeeded') {
      const file = job.resultFile
      toast.success(tr('job.notify.succeeded', { title: job.title }), {
        description: job.message ?? undefined,
        action: file
          ? { label: tr('job.download'), onClick: () => void filesApi.download(file.id, file.name) }
          : undefined,
      })
    } else if (job.status === 'failed') {
      toast.error(tr('job.notify.failed', { title: job.title }), {
        description: job.errorMessage ?? undefined,
      })
    }
  }
  return finished
}

/** 任务中心的数据：定期刷新；任务结束时提示（完成时可直接下载结果文件），并刷新页面上的数据 */
export function useRecentJobs() {
  const query = useQuery({
    queryKey: JOB_KEYS.recent,
    queryFn: jobsApi.recent,
    refetchInterval: (q) => (q.state.data?.active ? ACTIVE_INTERVAL : IDLE_INTERVAL),
  })
  const queryClient = useQueryClient()
  const data = query.data
  useEffect(() => {
    if (!data) return
    // 任务结束后刷新页面上的数据（如导入后的列表、任务一览）
    if (notifyFinished(data.list)) void queryClient.invalidateQueries()
  }, [data, queryClient])
  return query
}

/** 任务一览（自己的，或 all: true 时所有人的） */
export function useJobs(query: JobQuery) {
  const hasActive = (data?: PageResult<Job>) => data?.list.some(isJobActive)
  return useQuery({
    queryKey: JOB_KEYS.list(query),
    queryFn: () => jobsApi.list(query),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (hasActive(q.state.data) ? ACTIVE_INTERVAL : false),
  })
}

export function useCancelJob() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => jobsApi.cancel(id),
    onSuccess: (job) => {
      known.set(job.id, job.status)
      toast.success(tr('job.cancelRequested'))
      return queryClient.invalidateQueries({ queryKey: JOB_KEYS.all })
    },
  })
}

/**
 * 提交后台任务（业务接口返回 Job）：提示「已开始在后台处理」，任务中心立即刷新，结束时通知。
 * @example
 * const exportCustomers = useSubmitJob((q: CustomerQuery) => customersApi.export(q))
 * <Button onClick={() => exportCustomers.mutate(filters)} loading={exportCustomers.isPending}>导出</Button>
 */
export function useSubmitJob<TVariables = void>(
  submit: (variables: TVariables) => Promise<Job>,
  options?: Omit<UseMutationOptions<Job, Error, TVariables>, 'mutationFn'>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    ...options,
    mutationFn: submit,
    onSuccess: async (job, ...rest) => {
      watchJob(job)
      toast.info(tr('job.submitted', { title: job.title }), {
        description: tr('job.submittedHint'),
      })
      await queryClient.invalidateQueries({ queryKey: JOB_KEYS.all })
      return options?.onSuccess?.(job, ...rest)
    },
  })
}
