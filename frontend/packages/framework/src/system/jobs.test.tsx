import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { http as mock, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { useRecentJobs, useSubmitJob } from './jobs'
import type { Job, RecentJobs } from './types'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const job = (id: string, patch: Partial<Job> = {}): Job => ({
  id,
  type: 'customer.export',
  title: '客户导出',
  status: 'running',
  progress: 40,
  message: null,
  resultFile: null,
  errorMessage: null,
  attempts: 1,
  maxAttempts: 1,
  cancelRequested: false,
  createdBy: 'u-admin',
  createdByName: '管理员',
  createdAt: '2026-12-01T00:00:00Z',
  startedAt: '2026-12-01T00:00:01Z',
  finishedAt: null,
  ...patch,
})

let recent: RecentJobs = { active: 0, list: [] }
const server = setupServer(
  mock.get('*/api/jobs/recent', () => HttpResponse.json(recent)),
  mock.post('*/api/customers/export', () =>
    HttpResponse.json(job('j2', { status: 'queued', progress: 0 }), { status: 202 }),
  ),
)
beforeAll(() => server.listen())
afterEach(() => {
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
  vi.mocked(toast.info).mockClear()
})
afterAll(() => server.close())

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { queryClient, wrapper }
}

describe('useRecentJobs', () => {
  it('任务从执行中变为结束时通知（完成时可下载结果），页面刚打开时已结束的任务不通知', async () => {
    recent = {
      active: 1,
      list: [job('j1'), job('old', { status: 'succeeded', progress: 100 })],
    }
    const { queryClient, wrapper } = setup()
    const { result } = renderHook(() => useRecentJobs(), { wrapper })
    await waitFor(() => expect(result.current.data?.active).toBe(1))
    expect(toast.success).not.toHaveBeenCalled()

    recent = {
      active: 0,
      list: [
        job('j1', {
          status: 'succeeded',
          progress: 100,
          message: '已导出 57 件客户',
          resultFile: {
            id: 'f1',
            name: 'customers.csv',
            contentType: 'text/csv',
            size: 10,
            createdAt: '2026-12-01T00:00:02Z',
          },
        }),
        job('old', { status: 'succeeded', progress: 100 }),
      ],
    }
    await act(() => queryClient.refetchQueries())
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith(
      '「客户导出」已完成',
      expect.objectContaining({
        description: '已导出 57 件客户',
        action: expect.objectContaining({ label: '下载' }),
      }),
    )
  })

  it('提交后立即登记：下次刷新前已失败的任务也会通知', async () => {
    recent = { active: 0, list: [] }
    const { wrapper } = setup()
    const { result } = renderHook(
      () => ({
        recent: useRecentJobs(),
        submit: useSubmitJob(async () => {
          const res = await fetch('http://localhost/api/customers/export', { method: 'POST' })
          return (await res.json()) as Job
        }),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.recent.isSuccess).toBe(true))

    recent = {
      active: 0,
      list: [job('j2', { status: 'failed', errorMessage: '处理中发生错误，请联系管理员' })],
    }
    await act(() => result.current.submit.mutateAsync())
    expect(toast.info).toHaveBeenCalledWith(
      '「客户导出」已开始在后台处理',
      expect.objectContaining({ description: expect.any(String) }),
    )
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('「客户导出」失败', {
        description: '处理中发生错误，请联系管理员',
      }),
    )
  })
})
