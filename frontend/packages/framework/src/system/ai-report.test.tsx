import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { toast } from 'sonner'
import { useAuthStore } from '../core/stores/auth'
import { createSystemMocks } from '../mocks'
import { AiReportButton } from './ai-report'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const run = vi.fn((params: Record<string, unknown>) => `# 报告\n\n${JSON.stringify(params)}`)
const system = createSystemMocks({
  roles: [{ code: 'ai-user', name: 'AI', permissions: ['system:ai:use', 'customer:view'] }],
  users: [
    { username: 'ai', password: 'x', name: 'AI 用户', roles: ['ai-user'] },
    { username: 'plain', password: 'x', name: '普通用户', roles: [] },
  ],
  aiReports: { 'customer.overview': { permission: 'customer:view', run } },
})
const server = setupServer(...system.handlers)
beforeAll(() => server.listen())
afterEach(() => {
  server.resetHandlers()
  system.reset()
  run.mockClear()
  vi.mocked(toast.info).mockClear()
})
afterAll(() => server.close())

function login(username: string, permissions: string[]) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    avatar: null,
    roles: [],
    permissions,
  })
}

function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AiReportButton report="customer.overview" params={{ focus: '重点客户' }} />
    </QueryClientProvider>,
  )
}

describe('AiReportButton', () => {
  it('提交报告草稿的后台任务', async () => {
    login('ai', ['system:ai:use', 'customer:view'])
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'AI 报告' }))
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith(
        expect.stringContaining('AI 报告草稿'),
        expect.anything(),
      ),
    )
  })

  it('没有 AI 权限时不显示', async () => {
    login('plain', [])
    setup()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('button', { name: 'AI 报告' })).not.toBeInTheDocument()
  })
})
